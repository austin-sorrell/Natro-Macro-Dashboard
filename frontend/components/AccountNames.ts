import { createContext, useContext } from 'react'
import { accountName, AccountState, Scope } from './model'

export const AccountNames = createContext<AccountState[]>([])
export function useAccountName() {
  const registered = useContext(AccountNames)
  return (slot: Scope) =>
    registered.find((account) => account.id === slot)?.name ?? accountName(slot)
}
