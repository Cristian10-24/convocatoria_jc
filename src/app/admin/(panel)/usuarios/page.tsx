// /admin/usuarios: gestión de usuarios del panel (solo admin; para los demás es un 404).
import GestionUsuarios from "@/modules/auth/components/GestionUsuarios";
import { listarUsuarios } from "@/modules/auth/service";
import { exigirPagina } from "@/modules/auth/servidor";

export default async function Page() {
  const u = await exigirPagina("gestionar_usuarios");
  return <GestionUsuarios usuarios={await listarUsuarios()} yo={u.id} />;
}
