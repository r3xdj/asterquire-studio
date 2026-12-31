export function tone(category: string) {
  const root = category.split('/')[0].trim()
  const known: Record<string, string> = {
    'Computer Science': 'sky',
    'Quantum Computing': 'gold',
    Math: 'mint',
    Dev: 'sky',
    Cyber: 'violet',
    OI: 'amber',
    Fragments: 'pink',
    Journey: 'aqua',
    Testing: 'grey',
    未分類: 'grey',
    未設定: 'grey',
  }
  return Object.hasOwn(known, root)
    ? known[root]
    : ['sky', 'pink', 'mint', 'amber', 'aqua', 'violet'][
        Array.from(root).reduce((sum, c) => sum + c.charCodeAt(0), 0) % 6
      ]
}
