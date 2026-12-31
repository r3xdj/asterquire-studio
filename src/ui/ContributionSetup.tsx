import { useState } from 'react'
const workflow =
  "name: Contribution snake\non:\n  workflow_dispatch:\n  schedule:\n    - cron: '23 3 * * *'\n\npermissions:\n  contents: write\nconcurrency: contribution-snake\n\njobs:\n  generate:\n    if: github.ref == 'refs/heads/main'\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps:\n      - uses: actions/checkout@v6\n        with:\n          persist-credentials: false\n      - uses: Platane/snk/svg-only@d8f6715049803e982ee5ff501b6b9b7d5deeb09b # v3\n        with:\n          github_user_name: ${{ github.repository_owner }}\n          outputs: |\n            dist/snake-light.svg?color_snake=#7249a7&color_dots=#e5e9ef,#9be9a8,#40c463,#30a14e,#216e39\n            dist/snake-dark.svg?palette=github-dark&color_snake=#caacef&color_dots=#222830,#0e4429,#006d32,#26a641,#39d353\n      - name: Verify both animations\n        run: |\n          for svg in dist/snake-{light,dark}.svg; do\n            grep -q '@keyframes' \"$svg\"\n            grep -q 'viewBox=' \"$svg\"\n          done\n      - uses: peaceiris/actions-gh-pages@84c30a85c19949d7eee79c4ff27748b70285e453 # v4\n        with:\n          github_token: ${{ secrets.GITHUB_TOKEN }}\n          user_name: 'github-actions[bot]'\n          user_email: '41898282+github-actions[bot]@users.noreply.github.com'\n          publish_branch: output\n          publish_dir: ./dist\n          enable_jekyll: true\n          commit_message: Update contribution artwork\n"
export function ContributionSetup({ prefix, fill }: { prefix: string; fill: (value: string) => void }) {
  const [handle, set] = useState(() => prefix.split('/')[3] || '')
  const [message, say] = useState('')
  const valid = /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(handle) && !handle.includes('--')
  const suggested = 'https://raw.githubusercontent.com/' + handle + '/' + handle + '/output/snake-'
  return (
    <section className="contributionSetup">
      <h4>如何設定貢獻圖</h4>
      <ol>
        <li>
          準備同名的公開個人檔案庫，例如 <code>your-name/your-name</code>
          。已有自動更新流程可跳到第三步。
        </li>
        <li>
          將範本放在該庫 main 的 <code>.github/workflows/snake.yml</code>，確認 Actions 可寫入，從
          Actions 手動執行 Contribution snake。範本每天台北時間 11:23 排程更新，會將圖檔發佈到 output
          分支，請使用專屬分支。
        </li>
        <li>
          確認 output 有 <code>snake-light.svg</code> 和 <code>snake-dark.svg</code>
          。填入帳號可產生網址前綴，使用其他庫時直接修改上方欄位。
        </li>
        <li>
          預覽差異、套用並儲存。在 About 預覽檢查深淺主題與進度拖曳。須提供公開的 Platane/snk
          SVG，圖形不相容時會顯示備用連結。
        </li>
      </ol>
      <div className="row wrap">
        <input
          aria-label="貢獻圖 GitHub 帳號"
          placeholder="GitHub 帳號"
          value={handle}
          onChange={(e) => set(e.target.value.trim())}
        />
        <button disabled={!valid || suggested === prefix} onClick={() => fill(suggested)}>
          填入同名庫前綴
        </button>
      </div>
      <p>
        淺色　<code>{prefix}light.svg</code>
        <br />
        深色　<code>{prefix}dark.svg</code>
      </p>
      <details>
        <summary>查看工作流程範本</summary>
        <p>請核對內容後放入個人檔案庫。Studio 不會連線、更動權限或啟動 GitHub Actions。</p>
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(workflow)
              say('已複製工作流程')
            } catch {
              say('可手動複製下方範本')
            }
          }}
        >
          複製 snake.yml
        </button>{' '}
        <small role="status">{message}</small>
        <pre tabIndex={0}>{workflow}</pre>
      </details>
    </section>
  )
}
