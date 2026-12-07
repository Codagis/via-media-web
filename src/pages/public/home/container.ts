import { useMe } from '@/shared/auth/session'
import { Camera, ChartNoAxesColumn, MapPin, Megaphone, Truck, Wallet } from 'lucide-react'
import { useEffect } from 'react'
import { useNavigate } from 'react-router'

export const STEPS = [
  { title: 'A agência publica a campanha', text: 'Escolhe as zonas, as categorias de carro, os locais do vinil, o período e o valor por carro.' },
  { title: 'Frotas e motoristas reservam', text: 'Quem tem carros elegíveis é avisado, aceita os termos e indica as matrículas.' },
  { title: 'O instalador aplica o vinil', text: 'Fotos antes e depois tiradas no local, pela câmara do app, com prova de hora e localização.' },
  { title: 'Todos acompanham', text: 'Km percorridos, mapa da campanha, relatório final e pagamentos nas datas combinadas.' },
]

export const AUDIENCES = [
  {
    icon: Megaphone,
    title: 'Para agências e marcas',
    items: [
      'Campanhas por distrito, concelho e categoria de carro',
      'Fotos de cada carro instalado',
      'Km percorridos e mapa da campanha',
      'Relatório final para apresentar ao cliente',
    ],
  },
  {
    icon: Truck,
    title: 'Para frotas e motoristas TVDE',
    items: [
      'Campanhas compatíveis com os seus carros',
      'Valor fixo por carro por mês',
      'Pagamentos com recibo, nas datas da campanha',
      'Tudo no app: instalação, campanha e pagamentos',
    ],
  },
]

export const PROOFS = [
  { icon: Camera, title: 'Fotos verificadas', text: 'Só pela câmara do app, com hora e localização.' },
  { icon: MapPin, title: 'Km por GPS', text: 'Quilómetros por dia e por concelho, sem identificar o motorista.' },
  { icon: ChartNoAxesColumn, title: 'Painel em tempo real', text: 'Vagas, instalações e incidentes num só lugar.' },
  { icon: Wallet, title: 'Pagamentos organizados', text: 'Prestações, recibos e comprovativos de cada campanha.' },
]

export function useAppOpensLogin() {
  const navigate = useNavigate()
  useEffect(() => {
    void import('@capacitor/core').then(({ Capacitor }) => {
      if (Capacitor.isNativePlatform()) navigate('/login', { replace: true })
    })
  }, [navigate])
}

/** Estado e ações de AccountButton. */
export function useAccountButton() {
  const { data: me } = useMe()
  return { me }
}

/** Estado e ações de Home. */
export function useHome() {
  useAppOpensLogin()
}
