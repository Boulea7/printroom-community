import { useEffect, useState } from 'react'
import { Check, CircleAlert, CircleSlash, Info, Search } from 'lucide-react'
import {
  Combobox,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
} from '../upstream/coss/ui/combobox'
import { Button } from '../upstream/beautiful/raw/components/atoms/Button'
import { h3cProfile, h3cSeries } from '../h3c-materials.mjs'
import './HotendGuide.css'

const quick = ['PLA Basic', 'PETG HF', 'TPU 75A']
const normalize = (value) =>
  value
    .normalize('NFKC')
    .replace(/[\s_\p{Dash_Punctuation}\u2212]/g, '')
    .toUpperCase()
const matches = (name, term) => normalize(name).includes(normalize(term))
const labels = {
  ok: ['可用', Check],
  caution: ['不推荐', CircleAlert],
  blocked: ['不支持', CircleSlash],
  absent: ['无此口径'],
}
const shortNames = { standard: '标准热端', hf: 'HF 热端', direct: '2.85 专用' }

function Verdict({ level }) {
  const [label, Icon] = labels[level]
  return (
    <span className="hotend-verdict" data-level={level}>
      {Icon && <Icon size={14} aria-hidden="true" />}
      {label}
    </span>
  )
}

export default function HotendGuide({ device, initialMaterial, onSelect }) {
  const [name, setName] = useState(initialMaterial || quick[0])
  useEffect(() => setName(initialMaterial || quick[0]), [initialMaterial])
  const profile = h3cProfile(name, device)
  function choose(next) {
    if (!next) return
    setName(next)
    onSelect?.(next)
  }
  return (
    <section className="hotend-guide" aria-label="按耗材查兼容性">
      <div className="hotend-tools">
        <Combobox items={h3cSeries} value={name} filter={matches} onValueChange={choose} autoHighlight>
          <ComboboxInput
            size="lg"
            aria-label="搜索耗材系列"
            placeholder={`搜索 ${h3cSeries.length} 种耗材`}
            onFocus={(event) => event.currentTarget.select()}
            startAddon={<Search />}
            triggerProps={{ 'aria-label': '选择耗材系列' }}
          />
          <ComboboxPopup>
            <ComboboxEmpty>未收录此系列，请核对卷标</ComboboxEmpty>
            <ComboboxList>
              {(item) => (
                <ComboboxItem key={item} value={item}>
                  {item}
                </ComboboxItem>
              )}
            </ComboboxList>
          </ComboboxPopup>
        </Combobox>
        <div className="hotend-quick" role="group" aria-label="常用耗材">
          {quick.map((item) => (
            <Button
              key={item}
              type="button"
              size="sm"
              variant="quiet"
              aria-pressed={item === name}
              onClick={() => choose(item)}
            >
              {item}
            </Button>
          ))}
        </div>
      </div>
      {profile ? (
        <>
          <h3 className="hotend-current" aria-live="polite" aria-atomic="true">
            {profile.material}
            <span>线径 {profile.diameter} mm</span>
          </h3>
          {['TPU 85A', 'TPU 90A'].includes(profile.material) && (
            <div className="hotend-variant">
              <span>这张表对应 1.75 mm。若卷标是 2.85 mm，请另查专用热端。</span>
              <Button type="button" size="sm" variant="quiet" onClick={() => choose('Generic TPU')}>
                查看 2.85 mm 版
              </Button>
            </div>
          )}
          <table aria-label={profile.material + ' 的喷嘴口径与热端兼容性'}>
            <thead>
              <tr>
                <th scope="col">
                  口径 <span>mm</span>
                </th>
                {profile.hotends.map(({ key, label }) => (
                  <th scope="col" key={key} aria-label={label}>
                    <span className="hotend-full">{label}</span>
                    <span className="hotend-short">{shortNames[key]}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {profile.hotends[0].choices.map(({ value }, i) => (
                <tr key={value}>
                  <th scope="row">{value}</th>
                  {profile.hotends.map((end) => (
                    <td key={end.key}>
                      <Verdict level={end.choices[i].level} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {profile.feeds.length > 0 && (
            <>
              <h3>进料方式</h3>
              <dl className="hotend-feeds">
                {profile.feeds.map(({ key, label, level }) => (
                  <div key={key}>
                    <dt>{label}</dt>
                    <dd>
                      <Verdict level={level} />
                    </dd>
                  </div>
                ))}
              </dl>
            </>
          )}
          {profile.notes.length > 0 && (
            <aside className="hotend-notes" aria-label="进料和打印注意事项">
              <Info size={16} aria-hidden="true" />
              <ul>
                {profile.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </aside>
          )}
        </>
      ) : (
        <p role="status">当前机型没有这一系列的适配数据，请核对卷标和机型。</p>
      )}
    </section>
  )
}
