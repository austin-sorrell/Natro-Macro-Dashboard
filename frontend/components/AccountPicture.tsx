'use client'
import { useContext, useRef, useState } from 'react'
import { ImagePlus, ImageMinus } from 'lucide-react'
import { notify } from './Feedback'
import { AccountNames } from './AccountNames'
import type { AccountState, Scope } from './model'

export function AccountPicture({ slot }: { slot: Scope }) {
  const account = useContext(AccountNames).find(a => a.id === slot)
  return account?.avatar ? <img className="account-picture" src={account.avatar} alt="" /> : <span className="account-initial" aria-hidden="true">{Array.from(account?.name || (slot === 'all' ? 'All' : slot))[0].toUpperCase()}</span>
}

export function PictureEditor({ account, refresh }: { account: AccountState; refresh: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  async function save(file?: File) {
    setBusy(true)
    try {
      let body: Blob | undefined
      if (file) {
        if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024)
          throw Error('Choose a PNG, JPEG or WebP under 8 MB.')
        const image = await createImageBitmap(file)
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 96
        const side = Math.min(image.width, image.height)
        canvas.getContext('2d')!.drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,96,96)
        image.close()
        body = await new Promise<Blob>((resolve,reject) => canvas.toBlob(b => b ? resolve(b) : reject(Error('Could not read picture.')), 'image/png'))
      }
      const result = await fetch('/api/accounts/'+account.id+'/picture',{method:'PUT',body})
      if (!result.ok) throw Error('Could not save picture.')
      refresh()
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not read picture.')
    } finally {
      setBusy(false)
    }
  }
  return <>
    <input type="file" hidden ref={input} accept="image/jpeg,image/png,image/webp" onChange={e => {
      const file = e.target.files?.[0]
      e.target.value = ''
      if (file) void save(file)
    }} />
    {!account.avatar ? <button disabled={busy} onClick={() => input.current?.click()}><ImagePlus size={14}/>Add picture</button> : <button data-sensitive disabled={busy} onClick={() => save()}><ImageMinus size={14}/>Remove picture</button>}
  </>
}
