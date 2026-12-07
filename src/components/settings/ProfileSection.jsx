import { useState } from 'react'
import NumberField from '../NumberField'
import GlassCard from '../ui/GlassCard'
import SegmentedControl from '../ui/SegmentedControl'
import SettingsSection from './SettingsSection'
import { formatWeight } from '../../utils/format'
import { buildProfilePatch } from '../../utils/settingsForm'

const formatHeight = (v) => String(Math.round(Number(v)))

/**
 * « Profil & objectif » : taille, poids cible, unité. Tant que le profil n'est pas renseigné, champs vides
 * (pas de 178 cm / 70 kg par défaut) : les deux valeurs sont enregistrées ensemble avec `profileSetAt`.
 */
function ProfileSection({ settings, profileComplete, updateSettings, onUnitChange }) {
  const [draft, setDraft] = useState({ height: null, targetWeight: null })
  const lbs = settings.unit === 'lbs'

  // Un seul des deux champs saisi : le brouillon est gardé et on dit ce qui manque (rien n'est perdu en silence).
  const hasHeight = Number.isFinite(draft.height)
  const hasTarget = Number.isFinite(draft.targetWeight)
  const missingHint =
    profileComplete || hasHeight === hasTarget
      ? null
      : hasHeight
        ? 'Ajoute aussi ton objectif pour enregistrer'
        : 'Ajoute aussi ta taille pour enregistrer'

  const commit = (field, value) => {
    if (profileComplete) {
      updateSettings({ [field]: value, profileSetAt: settings.profileSetAt ?? Date.now() })
      return
    }
    const next = { ...draft, [field]: value }
    setDraft(next)
    const patch = buildProfilePatch(next)
    if (patch) updateSettings(patch)
  }

  return (
    <SettingsSection title="Profil & objectif" stagger={1}>
      <GlassCard className="space-y-4 p-4">
        {!profileComplete ? (
          <p className="rounded-2xl bg-accent/12 px-3.5 py-3 text-[14px] font-medium leading-snug text-accent-text">
            Renseigne ta taille et ton objectif pour activer l’IMC et la progression.
          </p>
        ) : null}
        <div className="grid grid-cols-2 gap-3">
          <NumberField
            label="Taille (cm)"
            value={profileComplete ? settings.height : draft.height}
            placeholder="ex. 170"
            min={120}
            max={230}
            decimals={0}
            format={formatHeight}
            onCommit={(height) => commit('height', height)}
          />
          <NumberField
            label={`Poids cible (${settings.unit})`}
            value={profileComplete ? settings.targetWeight : draft.targetWeight}
            placeholder={lbs ? 'ex. 150' : 'ex. 68'}
            min={lbs ? 66 : 30}
            max={lbs ? 550 : 250}
            decimals={1}
            format={formatWeight}
            onCommit={(targetWeight) => commit('targetWeight', targetWeight)}
          />
        </div>
        {missingHint ? (
          <p role="status" className="-mt-1 text-[13px] font-medium text-accent-text">
            {missingHint}
          </p>
        ) : null}
        <div className="flex items-center justify-between gap-4">
          <p className="text-[15px] font-medium text-text-primary">Unité</p>
          <SegmentedControl
            ariaLabel="Unité"
            value={settings.unit}
            onChange={(unit) => {
              setDraft((d) => ({ ...d, targetWeight: null }))
              onUnitChange(unit)
            }}
            className="w-[160px]"
            options={[
              { value: 'kg', label: 'kg' },
              { value: 'lbs', label: 'lbs' },
            ]}
          />
        </div>
      </GlassCard>
    </SettingsSection>
  )
}

export default ProfileSection
