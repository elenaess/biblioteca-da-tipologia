export type CommunityRoute =
  | { screen: "feed" }
  | { screen: "post"; id: string }
  | { screen: "profile"; username: string }
  | { screen: "edit" }
  | { screen: "people" }
  | { screen: "notifications" }
  | { screen: "moderation" };
