import type { Route } from './+types/home'
import { seo, siteJsonLd } from '@/shared/seo/seo'

export const meta: Route.MetaFunction = () =>
  seo({
    title: 'Publicidade em carros TVDE',
    description:
      'A Via Media liga agências e marcas a frotas e motoristas TVDE: campanhas em vinil nos carros, instalação com fotos verificadas, km por GPS e pagamentos organizados.',
    path: '/',
    jsonLd: siteJsonLd(),
  })

export { default } from '@/pages/public/home'
