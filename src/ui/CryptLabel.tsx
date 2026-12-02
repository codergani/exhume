interface CryptLabelProps {
  savedAt: string
}

export function CryptLabel({ savedAt }: CryptLabelProps) {
  return <p className="crypt-label">{`saved in your crypt · ${savedAt.slice(0, 10)}, not live data`}</p>
}
