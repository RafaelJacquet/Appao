import { redirect } from "next/navigation";

/** `/admin` n'a pas d'écran propre : la première zone est la collecte. */
export default function PageAdministration() {
  redirect("/admin/collecte");
}
