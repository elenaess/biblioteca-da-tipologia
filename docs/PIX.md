# Pix direto

A página de apoio oferece Stripe e Pix direto, com os mesmos quatro valores. O Pix é estático, usa a chave aleatória indicada pela curadoria e é gerado localmente, em BR Code com CRC16. O QR e o Copia e Cola contêm o mesmo payload. Não há criação de PaymentIntent para Pix direto, webhook ou confirmação automática. O pagador deve verificar o nome real do destinatário no banco.

A configuração fica em `packages/domain/src/project-config.ts`. O nome de apresentação é o projeto; a cidade foi deixada como `NAO INFORMADA` porque não foi indicada. Substitua pela cidade correta do recebedor antes da validação final. A chave Pix é pública por natureza neste checkout; nunca inclua credenciais bancárias ou chaves secretas do Stripe. Não é necessário alterar Supabase nem R2.
