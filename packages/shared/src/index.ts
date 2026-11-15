// Code partagé entre le serveur et le client : types des messages temps réel,
// types de l'API, constantes et (plus tard) les schémas de paramètres des jeux.
// Le paquet n'est pas compilé à part : Vite (front) et tsup/tsx (serveur) lisent directement le TypeScript.

export * from "./realtime";
export * from "./user";
