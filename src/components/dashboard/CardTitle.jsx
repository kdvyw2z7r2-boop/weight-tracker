/** Titre de carte de l'accueil : une seule échelle (17 px, gras) pour toutes les cartes. */
function CardTitle({ as: Component = 'h2', id, children, className = '' }) {
  return (
    <Component id={id} className={`text-[17px] font-bold tracking-[-0.01em] text-text-primary ${className}`}>
      {children}
    </Component>
  )
}

/** Sur-titre (« Dernière pesée · ven. 4 déc. », « Prochaine pesée ») : 13 px, secondaire. */
export function CardEyebrow({ children, className = '' }) {
  return <p className={`text-[13px] font-semibold text-text-secondary ${className}`}>{children}</p>
}

export default CardTitle
