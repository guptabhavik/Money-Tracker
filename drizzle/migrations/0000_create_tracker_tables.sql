CREATE TABLE public.user_settings (
  user_id uuid PRIMARY KEY DEFAULT auth.uid(),
  currency text NOT NULL DEFAULT 'INR' CHECK (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.categories (
  user_id uuid NOT NULL DEFAULT auth.uid(),
  id text NOT NULL CHECK (char_length(id) BETWEEN 1 AND 100),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 40),
  color text NOT NULL CHECK (char_length(color) <= 60),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);

CREATE TABLE public.expenses (
  user_id uuid NOT NULL DEFAULT auth.uid(),
  id text NOT NULL CHECK (char_length(id) BETWEEN 1 AND 100),
  amount numeric NOT NULL CHECK (amount > 0 AND amount <= 1000000000000),
  date date NOT NULL,
  category_id text NOT NULL CHECK (char_length(category_id) BETWEEN 1 AND 100),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);

CREATE TABLE public.income (
  user_id uuid NOT NULL DEFAULT auth.uid(),
  id text NOT NULL CHECK (char_length(id) BETWEEN 1 AND 100),
  amount numeric NOT NULL CHECK (amount > 0 AND amount <= 1000000000000),
  date date NOT NULL,
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);

CREATE TABLE public.budgets (
  user_id uuid NOT NULL DEFAULT auth.uid(),
  category_id text NOT NULL,
  monthly_limit numeric NOT NULL CHECK (monthly_limit > 0 AND monthly_limit <= 1000000000000),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, category_id),
  FOREIGN KEY (user_id, category_id) REFERENCES public.categories (user_id, id) ON DELETE CASCADE
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_settings, public.categories, public.expenses, public.income, public.budgets TO authenticated;
GRANT ALL ON public.user_settings, public.categories, public.expenses, public.income, public.budgets TO service_role;

ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.income ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budgets ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Own settings" ON public.user_settings FOR ALL TO authenticated
  USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Own categories" ON public.categories FOR ALL TO authenticated
  USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Own expenses" ON public.expenses FOR ALL TO authenticated
  USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Own income" ON public.income FOR ALL TO authenticated
  USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Own budgets" ON public.budgets FOR ALL TO authenticated
  USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));

-- Gives a new account its starter categories exactly once. Runs as the caller, so RLS applies.
CREATE FUNCTION public.ensure_ledger(starters jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not signed in';
  END IF;
  INSERT INTO public.user_settings (user_id) VALUES (auth.uid()) ON CONFLICT (user_id) DO NOTHING;
  IF FOUND THEN
    INSERT INTO public.categories (user_id, id, name, color)
    SELECT auth.uid(), c->>'id', c->>'name', c->>'color'
    FROM jsonb_array_elements(starters) AS c
    ON CONFLICT DO NOTHING;
  END IF;
END;
$$;

-- Replaces everything the caller has with a backup, all or nothing. Runs as the caller, so RLS applies.
CREATE FUNCTION public.replace_ledger(payload jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Not signed in';
  END IF;
  DELETE FROM public.budgets WHERE user_id = uid;
  DELETE FROM public.expenses WHERE user_id = uid;
  DELETE FROM public.income WHERE user_id = uid;
  DELETE FROM public.categories WHERE user_id = uid;

  INSERT INTO public.user_settings (user_id, currency) VALUES (uid, payload->>'currency')
  ON CONFLICT (user_id) DO UPDATE SET currency = EXCLUDED.currency;

  INSERT INTO public.categories (user_id, id, name, color)
  SELECT uid, c->>'id', c->>'name', c->>'color'
  FROM jsonb_array_elements(coalesce(payload->'categories', '[]'::jsonb)) AS c;

  INSERT INTO public.expenses (user_id, id, amount, date, category_id, note)
  SELECT uid, e->>'id', (e->>'amount')::numeric, (e->>'date')::date, e->>'categoryId', coalesce(e->>'note', '')
  FROM jsonb_array_elements(coalesce(payload->'expenses', '[]'::jsonb)) AS e;

  INSERT INTO public.income (user_id, id, amount, date, note)
  SELECT uid, i->>'id', (i->>'amount')::numeric, (i->>'date')::date, coalesce(i->>'note', '')
  FROM jsonb_array_elements(coalesce(payload->'income', '[]'::jsonb)) AS i;

  -- A limit whose category is not in the backup is dropped instead of failing the restore.
  INSERT INTO public.budgets (user_id, category_id, monthly_limit)
  SELECT uid, b->>'categoryId', (b->>'limit')::numeric
  FROM jsonb_array_elements(coalesce(payload->'budgets', '[]'::jsonb)) AS b
  WHERE EXISTS (SELECT 1 FROM public.categories c WHERE c.user_id = uid AND c.id = b->>'categoryId');
END;
$$;

REVOKE EXECUTE ON FUNCTION public.ensure_ledger(jsonb), public.replace_ledger(jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.ensure_ledger(jsonb), public.replace_ledger(jsonb) TO authenticated, service_role;