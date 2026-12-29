// /admin/cuenta: los datos de quien entró y su segundo paso. La ve cualquier rol.
import MiCuenta from "@/modules/auth/components/MiCuenta";
import { estadoSegundo } from "@/modules/auth/segundo/service";
import { exigirPagina } from "@/modules/auth/servidor";

export default async function Page() {
  const u = await exigirPagina();
  return <MiCuenta usuario={u} estado={await estadoSegundo(u.id)} />;
}
