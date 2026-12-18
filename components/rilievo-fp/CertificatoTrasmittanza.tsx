// Certificati di trasmittanza A4 dalla fotografia salvata (mai ricalcolati).
// Pagina 1 riepilogo del rilievo, poi una pagina per voce come il modello di FP PRO (Termotrasmittanza.ita).
import type { FotografiaCertificati } from '@/lib/fppro/trasmittanza/fotografia'

const num = (n: number, d: number) => n.toLocaleString('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d })
const data = (iso: string) => (iso ? new Date(iso).toLocaleDateString('it-IT') : '')

export const STILE_CERTIFICATO = `.cert{font:12px/1.45 Arial,sans-serif;color:#111;max-width:190mm;margin:0 auto;padding:8mm 0}
.cert table{border-collapse:collapse;width:100%;margin:6px 0}.cert th,.cert td{border:1px solid #999;padding:3px 5px;text-align:left;vertical-align:top}
.cert th{background:#eee}.cert td.n{text-align:right;white-space:nowrap}.cert h1{font-size:17px;margin:8px 0}.cert h2{font-size:14px;margin:12px 0 4px}
.cert .pagina+.pagina{break-before:page}.cert .pagina{break-inside:avoid-page}.cert tr{break-inside:avoid}
.cert .testata{display:flex;justify-content:space-between;gap:12px;border-bottom:1px solid #999;padding-bottom:6px;margin-bottom:8px}
.cert .formula{font-family:'Times New Roman',serif;font-size:15px;text-align:center;margin:10px 0}
.cert .frazione{display:inline-block;vertical-align:middle;text-align:center}.cert .frazione span{display:block;padding:0 6px}
.cert .frazione span+span{border-top:1px solid #111}.cert .risultato{font-size:16px;font-weight:bold;margin:10px 0}
.cert .firma{display:flex;justify-content:flex-end;margin-top:28px}.cert .firma div{width:70mm;border-top:1px solid #111;text-align:center;padding-top:4px}
.cert .ok{color:#166534}.cert .no{color:#b91c1c;font-weight:bold}@page{size:A4;margin:12mm}`

function Testata({ f }: { f: FotografiaCertificati }) {
  return (
    <div className="testata">
      <div>
        {f.azienda.logo && <img src={f.azienda.logo} alt="" style={{ maxHeight: 48, maxWidth: 180 }} />}
        <div style={{ fontWeight: 'bold' }}>{f.azienda.ragioneSociale}</div>
        <div>{f.azienda.indirizzo}</div>
        {f.azienda.piva && <div>P. IVA {f.azienda.piva}</div>}
      </div>
      <div style={{ textAlign: 'right' }}>
        <div>Cliente: <b>{f.cliente}</b></div>
        {f.cantiere && <div>Cantiere: {f.cantiere}</div>}
        <div>Comune: {f.comune || '—'} · Zona climatica {f.zona}</div>
        <div>Data: {data(f.creato)}</div>
      </div>
    </div>
  )
}

export default function CertificatoTrasmittanza({ f }: { f: FotografiaCertificati }) {
  return (
    <div className="cert">
      <section className="pagina">
        <Testata f={f} />
        <h1>Trasmittanza termica dei serramenti (Uw)</h1>
        <p>Calcolo effettuato in conformità alla norma UNI EN ISO 10077-1. Limite di zona {f.zona}: {num(f.limite, 2)} W/m²K ({f.fonteLimiti}).</p>
        <table>
          <thead>
            <tr><th>N.</th><th>Tipologia</th><th>Serie</th><th>L × H (mm)</th><th>Q.tà</th><th>Area (m²)</th><th>Uw (W/m²K)</th><th>Limite</th><th>Esito</th></tr>
          </thead>
          <tbody>
            {f.voci.map(v => {
              const rispettato = v.esito.uw <= f.limite
              return (
                <tr key={v.numero}>
                  <td>{v.numero}</td><td>{v.descrizione}</td><td>{v.serie}</td>
                  <td className="n">{v.L} × {v.H}</td><td className="n">{v.quantita}</td>
                  <td className="n">{num(v.esito.denominatore, 2)}</td><td className="n"><b>{num(v.esito.uw, 2)}</b></td>
                  <td className="n">{num(f.limite, 2)}</td>
                  <td className={rispettato ? 'ok' : 'no'}>{rispettato ? 'Rispettato' : 'Non rispettato'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <div className="firma"><div>Timbro e firma</div></div>
      </section>

      {f.voci.map(v => {
        const g = v.esito.grandezze
        const rispettato = v.esito.uw <= f.limite
        return (
          <section key={v.numero} className="pagina">
            <Testata f={f} />
            <h1>Voce {v.numero} · {v.descrizione}</h1>
            <p>Serie {v.serie} · {v.L} × {v.H} mm · quantità {v.quantita}</p>
            <p>Calcolo della trasmittanza termica effettuato utilizzando la seguente equazione in conformità alla norma UNI EN ISO 10077-1:</p>
            <div className="formula">
              U<sub>w</sub> = <span className="frazione">
                <span>A<sub>g</sub>·U<sub>g</sub> + A<sub>p</sub>·U<sub>p</sub> + A<sub>f</sub>·U<sub>f</sub> + L<sub>g</sub>·Ψ<sub>g</sub> + L<sub>p</sub>·Ψ<sub>p</sub></span>
                <span>A<sub>g</sub> + A<sub>p</sub> + A<sub>f</sub></span>
              </span>
            </div>
            <table>
              <tbody>
                <tr><td>A<sub>g</sub> area del vetro</td><td className="n">{num(g.ag, 6)} m²</td></tr>
                <tr><td>U<sub>g</sub> trasmittanza termica del vetro, dichiarata dal fornitore della vetrocamera
                  {v.parametri.bassoEmissivo ? ' (basso emissivo)' : ''}</td><td className="n">{num(g.ug, 2)} W/m²K</td></tr>
                <tr><td>A<sub>p</sub> area del pannello</td><td className="n">{num(g.ap, 6)} m²</td></tr>
                <tr><td>U<sub>p</sub> trasmittanza termica del pannello</td><td className="n">{num(g.up, 2)} W/m²K</td></tr>
                <tr><td>A<sub>f</sub> area dei profili</td><td className="n">{num(g.af, 6)} m²</td></tr>
                <tr><td>U<sub>f</sub> trasmittanza termica dei profili (media pesata sulle sezioni)</td><td className="n">{num(g.uf, 2)} W/m²K</td></tr>
                <tr><td>L<sub>g</sub> perimetro totale del vetro</td><td className="n">{num(g.lg, 4)} m</td></tr>
                <tr><td>Ψ<sub>g</sub> trasmittanza termica lineare del vetro{v.parametri.canalinaCalda ? ' (canalina calda)' : ''}</td><td className="n">{num(g.psiG, 3)} W/mK</td></tr>
                <tr><td>L<sub>p</sub> perimetro totale del pannello</td><td className="n">{num(g.lp, 4)} m</td></tr>
                <tr><td>Ψ<sub>p</sub> trasmittanza termica lineare del pannello</td><td className="n">{num(g.psiP, 3)} W/mK</td></tr>
              </tbody>
            </table>
            <h2>Sezioni dei profili (U<sub>f</sub> dai dati del sistema in FP PRO)</h2>
            <table>
              <thead><tr><th>Profili</th><th>Binario</th><th>U<sub>f</sub> (W/m²K)</th><th>Origine</th></tr></thead>
              <tbody>
                {v.esito.incroci.map(i => (
                  <tr key={`${i.codici.join('+')}#${i.binario}`}>
                    <td>{i.codici.join(' + ')}</td><td className="n">{i.binario || '—'}</td>
                    <td className="n">{num(i.uf, 2)}</td><td>{i.origine === 'serie' ? 'di serie' : 'incrocio'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="risultato">Il valore determinato risulta: U<sub>w</sub> = {num(v.esito.uw, 2)} W/m²K</p>
            <p>Limite zona climatica {f.zona}: {num(f.limite, 2)} W/m²K ({f.fonteLimiti}) — <span className={rispettato ? 'ok' : 'no'}>{rispettato ? 'rispettato' : 'NON rispettato'}</span></p>
            <p style={{ fontSize: 11 }}>Nota: il presente certificato è rilasciato per gli usi consentiti dalla legge.</p>
            <div className="firma"><div>Timbro e firma</div></div>
          </section>
        )
      })}
    </div>
  )
}
