import { Outlet } from 'react-router'
import { noIndex } from '@/shared/seo/seo'

/** Layout de todas as telas da aplicação (login, cadastro e áreas privadas): fora do Google. */
export const meta = () => noIndex('Área reservada')

export default function AppLayout() {
  return <Outlet />
}
