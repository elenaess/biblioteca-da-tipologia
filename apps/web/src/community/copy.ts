import { useLocale } from "../i18n/LocaleContext";
const phrases = {
  title: ["Comunidade", "Community", "Comunidad"],
  eyebrow: ["Um espaço pra conversa", "A place for conversation", "Un espacio para conversar"],
  description: ["Um espaço para discutir tipologia, compartilhar perspectivas e aprender em conjunto.", "Discuss typology, share perspectives and learn together.", "Un espacio para debatir tipología, compartir perspectivas y aprender juntos."],
  recent: ["Recentes", "Recent", "Recientes"], following: ["Seguindo", "Following", "Siguiendo"], articles: ["Artigos", "Articles", "Artículos"],
  post: ["Post", "Post", "Publicación"], article: ["Artigo", "Article", "Artículo"], poll: ["Enquete", "Poll", "Encuesta"],
  newPost: ["Nova publicação", "New post", "Nueva publicación"], publish: ["Publicar", "Publish", "Publicar"], publishing: ["Publicando…", "Publishing…", "Publicando…"],
  login: ["Entre na conta para participar.", "Sign in to participate.", "Inicia sesión para participar."], signIn: ["Entrar", "Sign in", "Iniciar sesión"],
  activate: ["Criar perfil público", "Create public profile", "Crear perfil público"], activateHint: ["Escolha como você aparecerá na comunidade. Seu e-mail não será exibido.", "Choose how you appear in the community. Your email is never displayed.", "Elige cómo aparecerás en la comunidad. Tu correo no se mostrará."],
  publicProfile: ["Perfil público", "Public profile", "Perfil público"], myProfile: ["Meu perfil", "My profile", "Mi perfil"], editProfile: ["Editar perfil", "Edit profile", "Editar perfil"],
  username: ["Nome de usuário", "Username", "Nombre de usuario"], usernameHint: ["3 a 24 caracteres: letras minúsculas, números e _.", "3–24 characters: lowercase letters, digits and _.", "3 a 24 caracteres: minúsculas, números y _."],
  bio: ["Biografia", "Biography", "Biografía"], typing: ["Tipagem", "Typing", "Tipología"], save: ["Salvar", "Save", "Guardar"], cancel: ["Cancelar", "Cancel", "Cancelar"],
  followers: ["Seguidores", "Followers", "Seguidores"], follow: ["Seguir", "Follow", "Seguir"], unfollow: ["Deixar de seguir", "Unfollow", "Dejar de seguir"],
  people: ["Pessoas", "People", "Personas"], searchPeople: ["Buscar por @usuário", "Search by @username", "Buscar por @usuario"],
  noPeople: ["Nenhum perfil encontrado.", "No profiles found.", "No se encontraron perfiles."],
  editorial: ["Artigos da curadoria", "Curated articles", "Artículos de curaduría"], curated: ["Curadoria", "Curated", "Curaduría"],
  read: ["Ler artigo", "Read article", "Leer artículo"], question: ["Pergunta da enquete", "Poll question", "Pregunta de la encuesta"], articleTitle: ["Título do artigo", "Article title", "Título del artículo"],
  body: ["Compartilhe uma ideia…", "Share an idea…", "Comparte una idea…"], articleBody: ["Escreva seu artigo em Markdown…", "Write your article in Markdown…", "Escribe tu artículo en Markdown…"], pollBody: ["Contexto (opcional)", "Context (optional)", "Contexto (opcional)"],
  option: ["Alternativa", "Option", "Opción"], addOption: ["Adicionar alternativa", "Add option", "Añadir opción"], preview: ["Prévia", "Preview", "Vista previa"], write: ["Escrever", "Write", "Escribir"],
  empty: ["Nenhuma publicação por aqui ainda.", "No posts here yet.", "Todavía no hay publicaciones aquí."], emptyFollowing: ["Siga pessoas para acompanhar as publicações delas.", "Follow people to see their posts.", "Sigue a personas para ver sus publicaciones."],
  retry: ["Tentar novamente", "Try again", "Volver a intentar"], load: ["Carregando…", "Loading…", "Cargando…"], more: ["Carregar mais", "Load more", "Cargar más"], back: ["Voltar à comunidade", "Back to community", "Volver a la comunidad"],
  like: ["Curtir", "Like", "Me gusta"], reply: ["Comentar", "Comment", "Comentar"], replies: ["Comentários", "Comments", "Comentarios"], replyBody: ["Escreva um comentário…", "Write a comment…", "Escribe un comentario…"],
  votes: ["votos", "votes", "votos"], voted: ["Seu voto", "Your vote", "Tu voto"], vote: ["Votar", "Vote", "Votar"],
  share: ["Copiar link", "Copy link", "Copiar enlace"], copied: ["Link copiado.", "Link copied.", "Enlace copiado."],
  edit: ["Editar", "Edit", "Editar"], remove: ["Excluir", "Delete", "Eliminar"], deleteConfirm: ["Excluir esta publicação? Esta ação não pode ser desfeita.", "Delete this post? This cannot be undone.", "¿Eliminar esta publicación? No se puede deshacer."],
  deleteReplyConfirm: ["Excluir este comentário?", "Delete this comment?", "¿Eliminar este comentario?"],
  deleteProfile: ["Excluir meu perfil público", "Delete my public profile", "Eliminar mi perfil público"], deleteProfileConfirm: ["Excluir o perfil público e suas publicações, seguidores, curtidas e votos? Sua conta da Biblioteca será preservada.", "Delete your public profile and its posts, follows, likes and votes? Your library account will remain.", "¿Eliminar el perfil público y sus publicaciones, seguidores, reacciones y votos? Tu cuenta se conservará."],
  report: ["Denunciar", "Report", "Denunciar"], reason: ["Motivo da denúncia", "Reason for report", "Motivo de la denuncia"], reportSent: ["Denúncia enviada à moderação.", "Report sent to moderators.", "Denuncia enviada a moderación."],
  moderation: ["Moderação", "Moderation", "Moderación"], noReports: ["Nenhuma denúncia pendente.", "No pending reports.", "Sin denuncias pendientes."], resolve: ["Encerrar denúncia", "Dismiss report", "Cerrar denuncia"],
  notifications: ["Notificações", "Notifications", "Notificaciones"], noNotifications: ["Nenhuma notificação.", "No notifications.", "No hay notificaciones."], markRead: ["Marcar como lidas", "Mark all as read", "Marcar como leídas"],
  followedYou: ["começou a seguir você.", "followed you.", "empezó a seguirte."], likedPost: ["curtiu sua publicação.", "liked your post.", "le dio me gusta a tu publicación."], repliedPost: ["comentou na sua publicação.", "commented on your post.", "comentó tu publicación."],
  error: ["Não foi possível concluir. Tente novamente.", "Could not complete the action. Try again.", "No se pudo completar. Inténtalo de nuevo."],
  unavailable: ["A comunidade ainda está sendo preparada.", "The community is still being prepared.", "La comunidad aún se está preparando."],
  duplicate: ["Esse registro já existe ou o nome está em uso.", "This already exists or the name is taken.", "Ya existe o el nombre está en uso."],
  throttled: ["Aguarde alguns instantes antes de tentar novamente.", "Please wait before trying again.", "Espera unos instantes antes de volver a intentar."],
  permission: ["Você não tem permissão para realizar esta ação.", "You do not have permission for this action.", "No tienes permiso para realizar esta acción."],
  invalid: ["Confira os campos e as alternativas.", "Check the fields and options.", "Revisa los campos y las opciones."],
  notFound: ["Não encontrado.", "Not found.", "No encontrado."],
  published: ["Publicação enviada.", "Post published.", "Publicación enviada."],
  accountHint: ["O nome e a foto são os mesmos da sua conta.", "Your name and photo come from your account.", "El nombre y la foto son los de tu cuenta."],
  readRules: ["Respeite as regras da comunidade e os direitos autorais.", "Respect community rules and copyright.", "Respeta las normas de la comunidad y los derechos de autor."],
} satisfies Record<string, [string,string,string]>;
export type Copy = (key: keyof typeof phrases) => string;
export function useCommunityCopy(): Copy {
  const { locale } = useLocale();
  const index = locale === "en" ? 1 : locale === "es" ? 2 : 0;
  return key => phrases[key][index];
}
