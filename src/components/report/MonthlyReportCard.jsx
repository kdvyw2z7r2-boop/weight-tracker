import { useId, useMemo, useRef, useState } from 'react'
import GlassButton from '../ui/GlassButton'
import GlassCard from '../ui/GlassCard'
import BadgeIcon from '../badges/BadgeIcon'
import { useToast } from '../../hooks/useToast'
import { fetchPhotoBlob, PhotoUnavailableError } from '../../utils/fetchImage'
import { formatDelta, formatWeight, formatWeightWithUnit } from '../../utils/format'
import { formatDateCompact } from '../../utils/locale'
import { formatCmDelta } from '../../utils/measurements'
import { computeMonthlyReport, defaultReportMonth, monthName, reportMonths, reportTitle } from '../../utils/monthlyReport'
import { buildReportContent, composeReportImage, makeReportFile, shareOrDownload } from '../../utils/shareImage'
import { formatSignedPace } from '../../utils/weightPlan'

function Stat({ label, value, detail }) {
  return (
    <div className="glass-sm px-3 py-2.5">
      <p className="text-[12px] font-medium text-text-secondary">{label}</p>
      <p className="mt-0.5 text-[16px] font-semibold tabular-nums text-text-primary">{value}</p>
      {detail ? <p className="text-[11px] text-text-secondary">{detail}</p> : null}
    </div>
  )
}

function Chevron({ direction }) {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
      <path d={direction === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function Thumb({ photo, label }) {
  return (
    <figure className="relative aspect-[9/16] w-full overflow-hidden rounded-[14px] bg-bg-elevated">
      {photo.url ? <img src={photo.url} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" /> : null}
      <figcaption className="absolute inset-x-1.5 bottom-1.5 truncate rounded-full bg-black/60 px-2 py-0.5 text-center text-[11px] font-semibold text-text-primary">
        {label}
      </figcaption>
    </figure>
  )
}

const rangeLabel = (report) =>
  `${formatDateCompact(report.from)} → ${report.isCurrent ? 'aujourd’hui' : formatDateCompact(report.to)}`

/**
 * Rapport du mois (Progrès) : tendance début → fin, min / max, rythme, mensurations, régularité,
 * badges du mois, avant / après du mois (≥ 2 photos). Partage en image 1080×1350, photos exclues
 * par défaut (« Inclure les photos »).
 */
function MonthlyReportCard({ stats, settings, measurements, photos, badges, refreshUrls }) {
  const now = useMemo(() => new Date(), [])
  const months = useMemo(() => reportMonths(stats.start?.date, now), [stats.start?.date, now])
  const [picked, setPicked] = useState(null)
  const month = picked && months.includes(picked) ? picked : defaultReportMonth(stats.start?.date, now)
  const [includePhotos, setIncludePhotos] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [pending, setPending] = useState(null)
  const sharingRef = useRef(false)
  const switchId = useId()
  const { show: showToast } = useToast()

  const report = useMemo(
    () => (month ? computeMonthlyReport({ month, stats, settings, measurements, photos, badges, now }) : null),
    [month, stats, settings, measurements, photos, badges, now],
  )

  if (!report) return null

  const index = months.indexOf(month)
  const title = reportTitle(month, now)
  const trend = report.trend
  const good = trend ? stats.isGood(trend.delta) : null
  const tone = good === true ? 'text-good-text' : good === false ? 'text-danger-text' : 'text-text-primary'
  const withPhotos = includePhotos && Boolean(report.photoPair)
  const shareKey = `${month}|${withPhotos ? 'photos' : 'sans'}`

  const share = async () => {
    if (sharingRef.current) return
    sharingRef.current = true
    try {
      // iOS : 2ᵉ toucher = partage du fichier déjà composé (geste frais).
      if (pending?.key === shareKey) {
        const result = await shareOrDownload(pending.file, title)
        if (result !== 'needs-gesture') setPending(null)
        if (result === 'downloaded') showToast('Image téléchargée')
        return
      }
      setSharing(true)
      const content = buildReportContent(report, {
        unit: stats.unit,
        title,
        rangeLabel: `Défi · ${rangeLabel(report)}`,
        isGood: stats.isGood,
        formatCmDelta,
      })
      let photoBlobs = null
      if (withPhotos) {
        let refreshed = null
        const refresh = () => (refreshed ??= refreshUrls())
        const [beforeBlob, afterBlob] = await Promise.all([
          fetchPhotoBlob(report.photoPair.before, { refresh }),
          fetchPhotoBlob(report.photoPair.after, { refresh }),
        ])
        photoBlobs = {
          beforeBlob,
          afterBlob,
          beforeLabel: formatDateCompact(report.photoPair.before.date),
          afterLabel: formatDateCompact(report.photoPair.after.date),
        }
      }
      const blob = await composeReportImage({ content, photos: photoBlobs })
      const file = makeReportFile(blob, month)
      const result = await shareOrDownload(file, title)
      if (result === 'needs-gesture') setPending({ key: shareKey, file })
      else if (result === 'downloaded') showToast('Image téléchargée')
    } catch (error) {
      showToast(error instanceof PhotoUnavailableError ? error.message : 'Impossible de créer l’image à partager.', {
        tone: 'error',
      })
    } finally {
      setSharing(false)
      sharingRef.current = false
    }
  }

  return (
    <GlassCard as="section" aria-labelledby="report-title" className="p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 id="report-title" className="truncate text-[17px] font-bold text-text-primary">
            {title}
          </h3>
          <p className="text-[13px] text-text-secondary">
            {rangeLabel(report)}
            {report.isCurrent ? ' · en cours' : ''}
          </p>
        </div>
        {months.length > 1 ? (
          <div className="-mr-2 flex shrink-0 items-center" role="group" aria-label="Mois du rapport">
            <button
              type="button"
              onClick={() => setPicked(months[index + 1])}
              disabled={index >= months.length - 1}
              aria-label={index < months.length - 1 ? `Mois précédent : ${monthName(months[index + 1], now)}` : 'Mois précédent'}
              className="press-button flex h-11 w-11 items-center justify-center text-text-primary disabled:opacity-30"
            >
              <Chevron direction="left" />
            </button>
            <button
              type="button"
              onClick={() => setPicked(months[index - 1])}
              disabled={index <= 0}
              aria-label={index > 0 ? `Mois suivant : ${monthName(months[index - 1], now)}` : 'Mois suivant'}
              className="press-button flex h-11 w-11 items-center justify-center text-text-primary disabled:opacity-30"
            >
              <Chevron direction="right" />
            </button>
          </div>
        ) : null}
      </div>

      {!report.hasData ? (
        <p className="mt-4 text-[14px] leading-relaxed text-text-secondary">Pas encore de pesée ce mois-ci.</p>
      ) : (
        <>
          {trend ? (
            <div className="mt-3">
              <p className={`text-[34px] font-bold leading-none tracking-[-0.03em] tabular-nums ${tone}`}>
                {report.entriesCount > 1 ? formatDelta(trend.delta, stats.unit) : formatWeightWithUnit(trend.end, stats.unit)}
              </p>
              <p className="mt-1.5 text-[13px] text-text-secondary">
                {report.entriesCount > 1
                  ? `Tendance ${formatWeight(trend.start)} → ${formatWeightWithUnit(trend.end, stats.unit)}`
                  : 'Une seule pesée ce mois-ci'}
              </p>
            </div>
          ) : null}

          <div className="mt-4 grid grid-cols-2 gap-2">
            {report.min != null && report.entriesCount > 1 ? (
              <Stat
                label="Min – max"
                value={`${formatWeight(report.min)} – ${formatWeight(report.max)}`}
                detail={`${stats.unit} · pesées brutes`}
              />
            ) : null}
            {report.entriesCount > 1 ? (
              <Stat
                label="Rythme moyen"
                value={report.pacePerWeek != null ? formatSignedPace(report.pacePerWeek, stats.unit) : '—'}
                detail={report.pacePerWeek == null ? 'Il faut 7 jours de pesées' : null}
              />
            ) : null}
            <Stat
              label="Régularité"
              value={report.adherence.expected ? `${report.adherence.done}/${report.adherence.expected}` : `${report.entriesCount}`}
              detail={report.adherence.expected ? 'pesées prévues' : 'pesées'}
            />
            <Stat label="Meilleure série" value={`${report.bestStreak}`} detail={`pesée${report.bestStreak > 1 ? 's' : ''} d’affilée`} />
          </div>

          {report.measurements.zones.length ? (
            <div className="mt-4">
              <p className="section-label">Mensurations</p>
              <ul className="mt-1.5 flex flex-wrap gap-1.5">
                {report.measurements.zones.map((zone) => (
                  <li key={zone.key} className="badge-tone badge-tone-neutral tabular-nums">
                    {zone.label} <span className="text-text-primary">{formatCmDelta(zone.delta)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {report.badges.length ? (
            <div className="mt-4">
              <p className="section-label">Badges du mois</p>
              <ul className="mt-2 flex flex-wrap gap-3">
                {report.badges.map((badge) => (
                  <li key={badge.id} className="flex items-center gap-2">
                    <BadgeIcon icon={badge.icon} category={badge.category} earned size={28} />
                    <span className="text-[13px] font-semibold text-text-primary">{badge.title}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {report.photoPair ? (
            <div className="mt-4">
              <p className="section-label">Avant / après du mois</p>
              <div className="mt-2 grid w-2/3 grid-cols-2 gap-2">
                <Thumb photo={report.photoPair.before} label={formatDateCompact(report.photoPair.before.date)} />
                <Thumb photo={report.photoPair.after} label={formatDateCompact(report.photoPair.after.date)} />
              </div>
            </div>
          ) : null}

          <div className="mt-5 flex items-center gap-3">
            {report.photoPair ? (
              <label htmlFor={switchId} className="flex min-h-11 flex-1 cursor-pointer items-center gap-2.5">
                <input
                  id={switchId}
                  type="checkbox"
                  role="switch"
                  checked={includePhotos}
                  onChange={(event) => setIncludePhotos(event.target.checked)}
                  className="peer sr-only"
                />
                <span
                  aria-hidden="true"
                  className="relative h-[26px] w-[44px] shrink-0 rounded-full bg-track transition-colors peer-checked:bg-accent peer-focus-visible:ring-2 peer-focus-visible:ring-accent/60 after:absolute after:left-[3px] after:top-[3px] after:h-5 after:w-5 after:rounded-full after:bg-text-primary after:transition-transform peer-checked:after:translate-x-[18px]"
                />
                <span className="text-[14px] font-medium text-text-primary">Inclure les photos</span>
              </label>
            ) : (
              <span className="flex-1" />
            )}
            <GlassButton variant="secondary" onClick={share} disabled={sharing} aria-busy={sharing} className="shrink-0">
              {sharing ? 'Préparation…' : pending?.key === shareKey ? 'Envoyer l’image' : 'Partager'}
            </GlassButton>
          </div>
        </>
      )}
    </GlassCard>
  )
}

export default MonthlyReportCard
