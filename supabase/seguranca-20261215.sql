-- 15/12/2026: revisão de segurança (Supabase Advisors). Já aplicado no projeto sistema-alra.
-- Funções que alteram dados ou são internas: ninguém chama pela API do site (só o banco e a chave de serviço).
revoke execute on function public.arquivar_publicadas(integer) from public, anon, authenticated;
revoke execute on function public.guard_pessoas() from public, anon, authenticated;
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
grant execute on function public.arquivar_publicadas(integer) to service_role;
-- Funções de checagem de acesso: usadas pelas regras (RLS) e pelo site logado; fora do alcance de quem não está logado.
revoke execute on function public.is_member() from public, anon;
revoke execute on function public.is_admin() from public, anon;
revoke execute on function public.is_diretor() from public, anon;
grant execute on function public.is_member() to authenticated, service_role;
grant execute on function public.is_admin() to authenticated, service_role;
grant execute on function public.is_diretor() to authenticated, service_role;
