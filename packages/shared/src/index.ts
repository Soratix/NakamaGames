// Code partagé entre le serveur et le client : types des messages temps réel,
// types de l'API, constantes et catalogue des jeux.
// Le paquet n'est pas compilé à part : Vite (front) et tsup/tsx (serveur) lisent directement le TypeScript.

export * from "./admin";
export * from "./answers";
export * from "./bluff";
export * from "./estimate";
export * from "./games";
export * from "./liste";
export * from "./quiz";
export * from "./realtime";
export * from "./rooms";
export * from "./undercover";
export * from "./user";
