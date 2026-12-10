import type { ProductSizeGuide } from '../data/catalog'
import '../size-guide.css'

export function SizeGuideTable({ guide }: { guide: ProductSizeGuide }) {
  return <>
    <div className="size-guide-scroll" role="region" aria-label="Замеры по размерам" tabIndex={0}>
      <table className="size-guide-table">
        <caption className="size-guide-caption">Размерная сетка</caption>
        <thead><tr><th scope="col">Размер</th>{guide.columns.map(column => <th scope="col" key={column} data-localize={false}>{column}</th>)}</tr></thead>
        <tbody>{guide.rows.map(row => <tr key={row.size}><th scope="row" data-localize={false}>{row.size}</th>{row.values.map((value, index) => <td key={index} data-localize={false}>{value || <span className="size-guide-missing">—</span>}</td>)}</tr>)}</tbody>
      </table>
    </div>
    {guide.note && <p className="size-guide-note" data-localize={false}>{guide.note}</p>}
  </>
}
