#!/usr/bin/env node
// Crée (ou réactive) un compte administrateur d'Appao.
//
//   APPAO_ADMIN_EMAIL=… APPAO_ADMIN_MOT_DE_PASSE=… APPAO_ADMIN_NOM=… npm run creer-admin
//
// Lit l'URL et la clé de service Supabase dans `.env.local`. N'affiche jamais de secret.

import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const LONGUEUR_MINIMALE = 12;

function arreter(message) {
  console.error(`Erreur : ${message}`);
  process.exit(1);
}

try {
  // Les variables déjà présentes dans l'environnement ne sont pas écrasées.
  process.loadEnvFile(fileURLToPath(new URL("../.env.local", import.meta.url)));
} catch {
  // Pas de .env.local : les variables doivent alors venir de l'environnement.
}

const email = process.env.APPAO_ADMIN_EMAIL?.trim().toLowerCase();
const motDePasse = process.env.APPAO_ADMIN_MOT_DE_PASSE ?? "";
const nom = process.env.APPAO_ADMIN_NOM?.trim();
const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const cleService = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

if (!email) arreter("la variable APPAO_ADMIN_EMAIL est absente ou vide.");
if (!nom) arreter("la variable APPAO_ADMIN_NOM est absente ou vide.");
if (motDePasse.length < LONGUEUR_MINIMALE) {
  arreter(`le mot de passe (APPAO_ADMIN_MOT_DE_PASSE) doit compter au moins ${LONGUEUR_MINIMALE} caractères.`);
}
if (!url || !cleService) {
  arreter("NEXT_PUBLIC_SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY manque dans .env.local.");
}

const supabase = createClient(url, cleService, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

/** Cherche un utilisateur Supabase Auth par e-mail (parcourt les pages de la liste). */
async function trouverParEmail(adresse) {
  for (let page = 1; ; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) arreter(`lecture des comptes impossible (${error.message}).`);
    const trouve = data.users.find((u) => u.email?.toLowerCase() === adresse);
    if (trouve) return trouve;
    if (data.users.length < 200) return null;
  }
}

const creation = await supabase.auth.admin.createUser({ email, password: motDePasse, email_confirm: true });

if (!creation.error) {
  const id = creation.data.user.id;
  const { error } = await supabase.from("profils").insert({ id, email, nom, role: "administrateur", actif: true });
  if (error) {
    // Pas de compte sans profil : on annule la création.
    await supabase.auth.admin.deleteUser(id);
    arreter(`création du profil impossible (${error.message}). Le compte n'a pas été créé.`);
  }
  console.log(`Compte administrateur créé pour ${email} (${nom}).`);
  process.exit(0);
}

const dejaPris = creation.error.code === "email_exists" || creation.error.status === 422;
if (!dejaPris) arreter(`création du compte impossible (${creation.error.message}).`);

const existant = await trouverParEmail(email);
if (!existant) arreter("l'e-mail est déjà utilisé mais le compte est introuvable.");

const { data: profil, error: erreurLecture } = await supabase
  .from("profils")
  .select("id")
  .eq("id", existant.id)
  .maybeSingle();
if (erreurLecture) arreter(`lecture du profil impossible (${erreurLecture.message}).`);

const { error: erreurEcriture } = profil
  ? await supabase.from("profils").update({ role: "administrateur", actif: true }).eq("id", existant.id)
  : await supabase.from("profils").insert({ id: existant.id, email, nom, role: "administrateur", actif: true });
if (erreurEcriture) arreter(`mise à jour du profil impossible (${erreurEcriture.message}).`);

console.log(
  `Le compte ${email} existait déjà : il est repassé administrateur et actif. Son mot de passe n'a pas été modifié.`,
);
