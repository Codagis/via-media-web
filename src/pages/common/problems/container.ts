import { useProblemList } from '@/components/common/problemList'

/** Estado e ações de ProblemsPage: a lista de Problemas da área, com os filtros e a página no endereço. */
export function useProblemsPage() {
  return { problems: useProblemList() }
}
