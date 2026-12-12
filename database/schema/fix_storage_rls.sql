-- Ensure media files are publicly readable and only admins can upload or update them.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('media', 'media', true, 52428800, null)
ON CONFLICT (id) DO UPDATE SET public = true;

DROP POLICY IF EXISTS "Allow all for media" ON storage.objects;
DROP POLICY IF EXISTS "Media bucket public read" ON storage.objects;
DROP POLICY IF EXISTS "Media bucket public insert" ON storage.objects;
DROP POLICY IF EXISTS "Media bucket public update" ON storage.objects;
DROP POLICY IF EXISTS "Media bucket public delete" ON storage.objects;
DROP POLICY IF EXISTS "Media bucket read by path" ON storage.objects;
DROP POLICY IF EXISTS "Admins upload media" ON storage.objects;
DROP POLICY IF EXISTS "Admins update media" ON storage.objects;
DROP POLICY IF EXISTS "Admins delete media" ON storage.objects;

CREATE POLICY "Media bucket public read" ON storage.objects
FOR SELECT USING (bucket_id = 'media');

CREATE POLICY "Admins upload media" ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'media'
  AND EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role = 'admin'
  )
);

CREATE POLICY "Admins update media" ON storage.objects
FOR UPDATE TO authenticated
USING (
  bucket_id = 'media'
  AND EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role = 'admin'
  )
)
WITH CHECK (
  bucket_id = 'media'
  AND EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role = 'admin'
  )
);

CREATE POLICY "Admins delete media" ON storage.objects
FOR DELETE TO authenticated
USING (
  bucket_id = 'media'
  AND EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role = 'admin'
  )
);

CREATE TABLE IF NOT EXISTS public.media (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT,
  filename TEXT,
  url TEXT NOT NULL,
  path TEXT,
  size_bytes BIGINT DEFAULT 0,
  mime_type TEXT,
  uploaded_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.media ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "media_all_access" ON public.media;
DROP POLICY IF EXISTS "media_read_all" ON public.media;
DROP POLICY IF EXISTS "media_write_auth" ON public.media;
DROP POLICY IF EXISTS "Media public read" ON public.media;
DROP POLICY IF EXISTS "Admins manage media" ON public.media;

CREATE POLICY "Media public read" ON public.media
FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY "Admins manage media" ON public.media
FOR ALL TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role = 'admin'
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role = 'admin'
  )
);

DROP POLICY IF EXISTS "user_roles_all" ON public.user_roles;
DROP POLICY IF EXISTS "user_roles_read_all" ON public.user_roles;
DROP POLICY IF EXISTS "user_roles_write_auth" ON public.user_roles;
DROP POLICY IF EXISTS "Roles managed by admin" ON public.user_roles;
DROP POLICY IF EXISTS "Roles viewable by self" ON public.user_roles;
CREATE POLICY "Roles viewable by self" ON public.user_roles
FOR SELECT TO authenticated
USING (auth.uid() = user_id);
