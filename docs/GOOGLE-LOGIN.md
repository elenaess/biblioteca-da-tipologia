# Identidade visual do login Google

O botão oficial Google Identity Services usa ID token e nonce, validados pelo Supabase existente. Não cria outro banco nem outra conta. O redirecionamento OAuth anterior continua disponível se o SDK ou a configuração não funcionarem.

## Configuração no Google Cloud e Cloudflare Pages

1. Google Auth Platform > Branding: nome Biblioteca da Tipologia, logotipo, email de suporte e URLs reais da página inicial e política de privacidade. Complete a verificação de marca quando exigida pelo Google. A tela de consentimento e o nome apresentado pertencem ao Google, não ao CSS do site.
2. Google Auth Platform > Clients: abra o cliente OAuth Web já usado no Supabase. Em Authorized JavaScript origins adicione https://bibliotecadatipologia.pages.dev e https://elenaess.github.io. Mantenha o callback Supabase existente em Authorized redirect URIs. Não substitua o cliente por outro sem configurar o Supabase para aceitar seu audience.
3. Cloudflare Pages > Settings > Variables and Secrets: configure VITE_GOOGLE_WEB_CLIENT_ID com o Client ID Web (terminado em .apps.googleusercontent.com). Configure também para o ambiente de produção e publique novamente. GitHub Actions já recebe GOOGLE_WEB_CLIENT_ID das variáveis do repositório.
4. Supabase Authentication > Providers > Google: confirme que o Client ID é o mesmo. Não exponha o Client Secret. Teste com uma conta existente antes de remover qualquer fallback.
5. Se o redirecionamento OAuth ainda mostrar o domínio técnico Supabase, a solução para esse fluxo é concluir o branding/verificação Google e, se necessário, configurar um domínio de autenticação próprio no Supabase. Não altere callbacks sem verificar o domínio. Custom domain pode exigir plano pago.

A mudança no GitHub não altera a configuração dos painéis Google Cloud, Cloudflare ou Supabase.
