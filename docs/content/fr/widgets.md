# Widgets de référence

Les widgets intégrés de PlayerVox OverCrow sont des widgets ordinaires,
écrits avec le SDK public, empaquetés par `overcrow-widget` et publiés dans
le catalogue signé comme les vôtres. Leurs sources se trouvent dans
[`widgets/`](../../../widgets/), dans le dépôt public, sous licence MIT :
lisez-les, copiez-les et servez-vous-en comme point de départ.

<!-- generated:widgets -->
| Widget | Description | ID | Permissions | Sources |
| --- | --- | --- | --- | --- |
| **Horloge** | Affiche l’heure locale et, en option, la date, au format 24 heures. | `com.playervox.overcrow.clock` | aucune | [widgets/clock/](../../../widgets/clock/) |
| **FPS** | Affiche la fréquence d’images présentée par le jeu, quand l’hôte dispose d’une source. | `com.playervox.overcrow.fps` | `fps.read` | [widgets/fps/](../../../widgets/fps/) |
| **Média** | Le morceau que joue votre lecteur de musique, avec sa pochette, et les boutons précédent, lecture/pause et suivant en mode interactif. | `com.playervox.overcrow.media` | `media.read`, `media.control` | [widgets/media/](../../../widgets/media/) |
| **Notes** | Vos notes et listes de tâches par-dessus le jeu : jusqu’à huit notes, chacune avec un texte libre et une liste de tâches, les mêmes pour tous les jeux. Lisez-les en mode passif ; en mode interactif, choisissez, créez, supprimez et modifiez-les dans le widget, et cochez les éléments. Elles restent sur cet ordinateur. | `com.playervox.overcrow.notes` | `notes.read`, `notes.write` | [widgets/notes/](../../../widgets/notes/) |
| **Performances** | CPU et mémoire du jeu, et les températures que cet ordinateur expose. | `com.playervox.overcrow.performance` | `telemetry.read`, `fps.read` | [widgets/performance/](../../../widgets/performance/) |
| **Journal de sessions** | Les sessions de jeu terminées de votre jeu, de la plus récente à la plus ancienne : date, heure de début et durée, cinq par page. Enregistrées sur votre appareil sans compte, fusionnées avec votre journal PlayerVox si vous synchronisez. Supprimez une session après confirmation. | `com.playervox.overcrow.playervox.journal` | `journal.read`, `journal.delete` | [widgets/playervox-journal/](../../../widgets/playervox-journal/) |
| **Ma note** | Votre note PlayerVox du jeu Steam auquel vous jouez : son grade et son score, et en mode interactif trois critères et un avis facultatif à publier ou mettre à jour. Nécessite votre compte PlayerVox. | `com.playervox.overcrow.playervox.rating` | `playervox.rating.read`, `playervox.rating.write` | [widgets/playervox-rating/](../../../widgets/playervox-rating/) |
| **Avis des joueurs** | Ce que les joueurs de PlayerVox pensent du jeu auquel vous jouez : trois avis par page avec la note et le score de chaque joueur, dans votre langue quand une traduction existe. Limitez-les aux joueurs que vous suivez depuis le menu du widget. Nécessite votre compte PlayerVox. | `com.playervox.overcrow.playervox.reviews` | `playervox.reviews.read` | [widgets/playervox-reviews/](../../../widgets/playervox-reviews/) |
| **Note PlayerVox** | La note de la communauté PlayerVox pour votre jeu Steam, avec son score, son nombre de votes et trois critères. Sans compte ; le badge reste toujours visible. | `com.playervox.overcrow.playervox.score` | `playervox.score.read` | [widgets/playervox-score/](../../../widgets/playervox-score/) |
| **Build** | Suivez votre build Path of Exile 2 pas à pas : le passif à prendre et son chemin, les gemmes à trouver, les conseils d’équipement de l’auteur. Épinglez ce que vous voulez voir en jeu. Les passifs se cochent depuis le journal du jeu ; chaque étape se corrige à la main. Client autonome (hors Steam) : ajoutez le jeu dans Jeux, « Ajouter un jeu ». Widget en anglais. Gemmes : RePoE, d’après les fichiers du jeu. Images © Grinding Gear Games. PlayerVox n’est pas affilié à Grinding Gear Games. | `com.playervox.overcrow.poe2.build` | `gameEvents`, `storage` | [widgets/poe2-build/](../../../widgets/poe2-build/) |
| **Session** | Affiche la durée de la session de jeu en cours. | `com.playervox.overcrow.session` | `session.read` | [widgets/session/](../../../widgets/session/) |
| **Succès Steam** | Vos succès Steam du jeu en cours : progression, derniers débloqués et prochains à obtenir, avec leur rareté. Choisissez quoi afficher, suivez jusqu'à trois succès. Mis à jour chaque minute. Il faut Steam connecté dans PlayerVox OverCrow, votre lien de profil et des détails de jeu publics. Votre clé Steam gère aussi vos échanges : ce widget ne fait que lire, la clé ne va qu'à api.steampowered.com. Révocation : steamcommunity.com/dev/apikey. PlayerVox n'est pas affilié à Valve Corporation. | `com.playervox.overcrow.steam.achievements` | `game.read`, `accounts`, `network`, `links`, `storage` | [widgets/steam-achievements/](../../../widgets/steam-achievements/) |
| **Chronomètre** | Un chronomètre au centième de seconde, démarré, mis en pause et réinitialisé par ses boutons ou les raccourcis de l’hôte. | `com.playervox.overcrow.stopwatch` | `stopwatch.read`, `stopwatch.control` | [widgets/stopwatch/](../../../widgets/stopwatch/) |
| **Chat Twitch** | Lisez et envoyez des messages dans le chat Twitch public de votre choix : vos chaînes favorites, l’historique défilant avec emotes et réponses en mode interactif, les derniers messages qui s’effacent en mode passif. Nécessite votre compte Twitch. | `com.playervox.overcrow.twitch.chat` | `twitch.chat.read`, `twitch.chat.compose` | [widgets/twitch-chat/](../../../widgets/twitch-chat/) |
| **Objectifs du live** | Votre objectif Twitch, vos followers et le Hype Train, par-dessus votre jeu. Pour les streamers : l'objectif en cours de votre chaîne et sa progression, le total de followers et le dernier arrivé, et le Hype Train pendant qu'il roule. Choisissez quoi afficher. Mis à jour en direct, ou toutes les 20 secondes quand les événements en direct de Twitch sont coupés. Il faut connecter Twitch dans PlayerVox OverCrow. Fonctionne avec Twitch, en lecture seule. PlayerVox n'est pas affilié à Twitch. | `com.playervox.overcrow.twitch.goals` | `accounts`, `network` | [widgets/twitch-goals/](../../../widgets/twitch-goals/) |
| **Checklist** | Ce qu’il vous reste à faire dans Warframe aujourd’hui et cette semaine, et quand ça repart à zéro : Sortie, Chasse aux Archontes, Cellules de Netra, Circuit et Ondes Nocturnes, plus la prochaine visite de Baro Ki’Teer. Se coche seul pendant la partie ; un clic coche ou corrige chaque case. PlayerVox n’est pas affilié à Digital Extremes. | `com.playervox.overcrow.warframe.dailies` | `gameEvents`, `storage` | [widgets/warframe-dailies/](../../../widgets/warframe-dailies/) |
| **Chasse aux Eidolons** | Chronomètre chaque capture d’Eidolon dans les Plaines face à votre record, et affiche la nuit restante à Cetus. Garde votre record et vos dernières chasses sur cet ordinateur. PlayerVox n’est pas affilié à Digital Extremes. | `com.playervox.overcrow.warframe.eidolon-hunt` | `gameEvents`, `storage` | [widgets/warframe-eidolon-hunt/](../../../widgets/warframe-eidolon-hunt/) |
| **Marché Warframe** | Recherche les objets PC publics dans un catalogue en cache, affiche les vendeurs et acheteurs en ligne d’un objet dans deux onglets et copie un message d’échange sur un clic. | `com.playervox.overcrow.warframe.market` | `network`, `storage`, `clipboardWrite` | [widgets/warframe-market/](../../../widgets/warframe-market/) |
| **Briefing de mission** | Pendant le chargement d’une mission Warframe : la faction ennemie et son niveau, les dégâts à utiliser et celui à éviter, et ce qui change la mission (Route de l’Acier, Fissure du Néant, condition de Sortie). PlayerVox n’est pas affilié à Digital Extremes. | `com.playervox.overcrow.warframe.mission-briefing` | `gameEvents` | [widgets/warframe-mission-briefing/](../../../widgets/warframe-mission-briefing/) |
| **Récompenses de mission** | Ce que votre mission Warframe peut rapporter, et quand : compte à rebours de la prochaine rotation, butin du plus rare au plus courant, votre relique en Fissure du Néant et les paliers du Circuit, puis un court récap. Taux : Digital Extremes, sans garantie. PlayerVox n’est pas affilié à Digital Extremes. | `com.playervox.overcrow.warframe.mission-rewards` | `gameEvents`, `storage` | [widgets/warframe-mission-rewards/](../../../widgets/warframe-mission-rewards/) |
| **Prix des reliques** | Au-dessus des cartes de récompense des reliques de Warframe : le prix de chaque objet sur warframe.market, ses ducats et la meilleure offre. Prix en direct depuis warframe.market : le prix médian des cinq vendeurs les moins chers en jeu ou en ligne. Images des pièces : wiki officiel de Warframe, © Digital Extremes. PlayerVox n’est pas affilié à Digital Extremes ni à warframe.market. | `com.playervox.overcrow.warframe.relic-prices` | `network`, `storage`, `gameEvents` | [widgets/warframe-relic-prices/](../../../widgets/warframe-relic-prices/) |
<!-- /generated:widgets -->

## Ce que contient le dossier d’un widget

- les sources du paquet : `manifest.json`, `view.ocml`, `style.ocss`,
  `logic.ts`, `locales/`, `LICENSE` ;
- `listing.json`, son texte pour la marketplace ;
- `assets/preview.png`, son aperçu dans la marketplace : l’image de son
  scénario `preview`, cadrée et mise en scène par
  `node scripts/compose-previews.mjs` ;
- `tests/` : les tests unitaires de la logique, et des scénarios avec leurs
  images de référence dans les deux thèmes, les deux langues et deux
  échelles, joués par `overcrow-widget test` dans le runtime headless
  de PlayerVox OverCrow ;
- `README.md` : ce qu’il affiche, son menu, ses permissions, son
  fonctionnement et son coût.

## Ce que chacun montre

| Pour voir comment… | Lisez |
| --- | --- |
| se déclencher à chaque minute ou seconde de l’heure locale, suivre une option du menu | Horloge |
| s’abonner à un service et afficher une valeur manquante | FPS, Session |
| disposer une liste de valeurs en grille, masquer une ligne du menu que la machine ne peut pas alimenter | Performances |
| afficher une image fournie par OverCrow, relancer un abonnement qui s’est terminé | Média |
| commander un service sur une action de l’utilisateur, laisser OverCrow faire avancer une durée | Chronomètre |
| modifier du texte avec un formulaire lié à un intent d’écriture, conserver des brouillons | Notes, Ma note |
| dessiner sur un canvas | Note PlayerVox, Ma note |
| parcourir un service page par page et réagir à une révision | Avis des joueurs, Journal de sessions |
| maintenir une longue liste défilante sur sa fin, envoyer un message | Chat Twitch |
| appeler une API HTTP, la mettre en cache dans le stockage, copier dans le presse-papiers | Marché Warframe |
| utiliser un service connecté (Steam) : aucune clé dans le widget, une grande réponse lue par tranches, des images d’un CDN avec replis | Succès Steam |
| utiliser un service connecté OAuth (Twitch) : scopes dans le manifeste, routes lues seulement quand elles s’affichent, un décompte local | Objectifs du live |
| suivre les événements d’un jeu, chronométrer depuis leurs heures exactes, garder des records dans le stockage | Chasse aux Eidolons |

Marché Warframe n’est pas un widget intégré : widget PlayerVox du catalogue,
installé à la demande, il montre des routes réseau avec une limite de
réponse déclarée, le stockage pour un catalogue en cache et une copie dans
le presse-papiers sur un clic.

## Travailler sur l’un d’eux

Depuis une copie de travail du dépôt, liez aux widgets le SDK de cette
révision, puis vérifiez l’un d’eux, empaquetez-le et lancez ses tests
unitaires :

```sh
node scripts/prepare-widgets.mjs
overcrow-widget check widgets/clock
overcrow-widget package widgets/clock
node --test widgets/clock/tests/logic.test.mjs
```

`prepare-widgets.mjs` demande que le SDK soit construit d’abord (`npm ci`
puis `npm run build` dans `sdk/`). Les quatre templates
d’`overcrow-widget init` se trouvent dans
[`templates/`](../../../templates/), et des exemples complets, écrits pour
ces pages, dans [`docs/content/examples/`](../examples/) : `weather` appelle
une API HTTP, `countdown` utilise un minuteur, un canvas, un menu
contextuel et le stockage, `run-log` lit un service avec la clé du joueur,
`quest-log` avec une connexion OAuth, et `steam-stats` lit Steam, un service
intégré.
