import { Loading } from '@/shared/ui/kit'
import { Navigate } from 'react-router'
import { usePaymentsIndex } from './container'
import './style.css'

export default function PaymentsIndex() {
  const { me, search } = usePaymentsIndex()
  if (!me) return <Loading />
  const tab = search.get('tab')
  if (tab === 'receipts') return <Navigate to="/agency/payments/pay" replace />
  if (tab === 'pay') return <Navigate to="/agency/payments/pay?tab=topay" replace />
  return <Navigate to={me.directBrand ? '/agency/payments/pay' : '/agency/payments/receive'} replace />
}
