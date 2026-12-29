// /admin/usuarios: gestión de usuarios del panel (solo admin; para los demás es un 404).
import GestionUsuarios from "@/modules/auth/components/GestionUsuarios";
import { listarUsuarios } from "@/modules/auth/service";
import { esObligatorio } from "@/modules/auth/segundo/service";
import { exigirPagina } from "@/modules/auth/servidor";

export default async function Page() {
  const u = await exigirPagina("gestionar_usuarios");
  const [usuarios, obligatorio] = await Promise.all([listarUsuarios(), esObligatorio()]);
  return <GestionUsuarios usuarios={usuarios} yo={u.id} obligatorio={obligatorio} />;
}
