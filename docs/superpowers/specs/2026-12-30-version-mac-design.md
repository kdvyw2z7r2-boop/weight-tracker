# Version Mac (grand écran)

Validé le 2026-12-30.

**But** : retrouver les mêmes données que sur le téléphone, avec un vrai confort sur Mac, sans second projet à maintenir.

**Approches** : app web adaptée et installable dans le Dock (retenue : même code, mises à jour automatiques, même synchronisation) ;
app native .app (écartée : compilation, signature Apple et mises à jour à gérer en plus).

**Règles**
- Tout s'active à partir de 1024 px (`lg:`). En dessous, l'affichage mobile est inchangé.
- Barre latérale à la place des onglets ; le bouton flottant devient « + Ajouter » en haut des écrans.
- Accueil, Journal, Photos, Progrès et Réglages sur deux colonnes ; courbes et photos plus grandes.
- Souris : corbeille au survol (ou au focus) d'une pesée ; annulation inchangée.
- Clavier : `N` = nouvelle pesée, `1` à `5` = écrans. Touches physiques pour les chiffres (AZERTY).
  Inactif dans un champ, avec ⌘/⌃/⌥ ou quand un dialogue est ouvert.
- Dialogues centrés.
- Installation : étapes Safari (Fichier → Ajouter au Dock) et Chrome.
- Compte : le code est aussi gardé dans un cookie, que Safari copie dans l'app du Dock (le localStorage ne l'est pas).
  Priorité : lien `?id=`, puis localStorage, puis cookie. Repli : coller le code dans Réglages → Compte.

**Hors périmètre** : barre de menus macOS, app signée, mode clair.
