# Pagamentos de apoio (Stripe)

O site utiliza Stripe Elements e uma Edge Function pública `create-support-payment`, que cria PaymentIntents sem cobrar até a confirmação pelo usuário. As origens GitHub Pages e Cloudflare Pages são autorizadas explicitamente.

## Configurar e publicar

- O frontend usa `VITE_STRIPE_PUBLISHABLE_KEY` (pk_live_ ou pk_test_). GitHub Actions e Cloudflare Pages têm ambientes de build distintos. Nas duas origens oficiais, se a variável não for configurada, o frontend usa a chave pública já utilizada pelo projeto no GitHub.
- No Supabase, cadastre `STRIPE_SECRET_KEY` (sk_live_/sk_test_ ou chave restrita rk_ com acesso de escrita a PaymentIntents). As duas chaves devem pertencer à mesma conta e ao mesmo modo. Nunca exponha a chave secreta no frontend.
- Publique a função: `supabase functions deploy create-support-payment --no-verify-jwt --use-api`.
- Para testar CORS sem criar nenhum pagamento, execute:

```bash
curl -i -X OPTIONS 'https://ghendeqnxybayhzhsjgz.supabase.co/functions/v1/create-support-payment' \
  -H 'Origin: https://bibliotecadatipologia.pages.dev' \
  -H 'Access-Control-Request-Method: POST' \
  -H 'Access-Control-Request-Headers: apikey,content-type'
```

Espere HTTP 204 e `Access-Control-Allow-Origin: https://bibliotecadatipologia.pages.dev`. Se houver erro ao preparar o pagamento, consulte os logs da Edge Function: códigos de erro do Stripe são registrados sem segredos. Valide pagamentos completos primeiro em modo de teste.
