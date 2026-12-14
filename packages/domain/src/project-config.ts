// Public client configuration. Access is enforced by Supabase Auth and RLS.
// Never put service-role keys or OAuth client secrets in this file.
export const projectConfig = {
  supabaseUrl: "https://ghendeqnxybayhzhsjgz.supabase.co",
  supabasePublishableKey: "sb_publishable_viEiVYReiibxFFdN_qALZA_x1eQYWYa",
  // Public Stripe key already used by the GitHub Pages deployment; never add sk_/rk_ keys here.
  stripePublishableKey: "pk_live_51TfPN9A6agt7OxY4j6uL6zY9YthmkD2hwauPOoCUw78lEzgz5qzdOXUEnZ0JqrmAKQveyCBFlEiWJLAAYlKEYXPT00zXx5zNu3",
  webUrl: "https://elenaess.github.io/biblioteca-da-tipologia/",
  mobileRedirectUrl: "bibliotecadatipologia://auth/callback",
} as const;
