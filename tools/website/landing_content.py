"""Search landing pages, one entry per slug: website/public/<slug>/{,pl/,de/,es/}index.html.

Each language is written on its own, not translated line by line. Text is HTML; `faq` also becomes FAQPage JSON-LD.
To add a page, add a slug here, give it an `ft_<key>` label in index.html's I18N if the footer should link it, and regenerate.
"""

LANDING = {
"offline-insect-identification": {
 "en": dict(
   nav="Identify insects offline",
   title="Offline insect identification app — Critterboard",
   desc="Identify insects from a photo with no signal. Critterboard runs the AI on your phone: free, open source, no account. On iOS and Android in Q1 2027.",
   eyebrow="NO SIGNAL NEEDED",
   h1="Identify insects offline.",
   lead="Most of the good bugs live where the signal doesn't. Critterboard identifies insects from a photo on the phone itself, so it works in a forest, up a mountain or in airplane mode.",
   sections=[
     ("What works without a connection", [
       ("ul", ["<b>Identification:</b> take a photo and get a species name with a confidence score.",
               "<b>Your collection:</b> every catch goes into your Dex with its species card: habitat, size, range and diet.",
               "<b>The map:</b> an offline map of Europe or North America with a pin for each catch.",
               "<b>The game:</b> XP, quests, badges and streaks."])]),
     ("How it can work offline", [
       "Critterboard downloads a small image-recognition model once and runs it on your phone. The photo doesn't have to go to a server and back, so there is nothing to wait for and nothing to upload.",
       "There is a pack for each region. The Europe pack knows 2,062 species and the North America pack 1,966: mostly insects, plus spiders and their relatives, slugs and snails."]),
     ("Before you set off", [
       "Download the pack for your region on Wi-Fi: 100 MB for Europe or 88 MB for North America. That includes the model, the species icons and the map. After that you can switch the connection off."]),
     ("What still needs internet", [
       ("ul", ["Downloading or updating a pack.",
               "Rankings, friends and shared sightings. They are optional and off by default.",
               "Looking a photo up in Google Lens or Bing, which sends that one photo, and only when you tap the button."])]),
     ("What to expect from the results", [
       "Some species look almost identical, and no app can separate all of them from a photo. Critterboard shows how confident it is and lets you name the bug yourself when it gets one wrong. Don't rely on it to decide whether something is safe to touch."]),
   ],
   faq=[("Is it free?", "Yes. There are no ads, subscriptions or in-app purchases, and the code is open source under the MIT license."),
        ("Do I need an account?", "No. Install the app, download the pack and start."),
        ("Which countries does it cover?", "There are two packs, Europe and North America. Other regions are planned.")]),
 "pl": dict(
   nav="Rozpoznawanie offline",
   title="Rozpoznawanie owadów offline – aplikacja Critterboard",
   desc="Rozpoznaj owada ze zdjęcia bez zasięgu. Model AI działa w telefonie: za darmo, bez konta, open source. Na iOS i Androida w I kwartale 2027.",
   eyebrow="ZASIĘG NIEPOTRZEBNY",
   h1="Rozpoznawanie owadów bez internetu.",
   lead="Najciekawsze owady zwykle siedzą tam, gdzie nie ma zasięgu. Critterboard rozpoznaje je ze zdjęcia bezpośrednio w telefonie, więc działa w lesie, w górach i w trybie samolotowym.",
   sections=[
     ("Co działa bez połączenia", [
       ("ul", ["<b>Rozpoznawanie:</b> robisz zdjęcie i dostajesz nazwę gatunku wraz z pewnością wyniku.",
               "<b>Kolekcja:</b> każde znalezisko trafia do Dexa razem z kartą gatunku: siedlisko, rozmiar, zasięg i pokarm.",
               "<b>Mapa:</b> mapa Europy lub Ameryki Północnej offline z pinezką przy każdym znalezisku.",
               "<b>Gra:</b> XP, zadania, odznaki i passa."])]),
     ("Dlaczego to działa offline", [
       "Critterboard raz pobiera mały model rozpoznawania obrazu i uruchamia go w telefonie. Zdjęcie nie musi wędrować na serwer i z powrotem, więc nie ma na co czekać ani czego wysyłać.",
       "Każdy region ma swój pakiet. Pakiet Europa zna 2062 gatunki, a Ameryka Północna 1966: głównie owady, a do tego pająki i ich krewnych oraz ślimaki."]),
     ("Zanim ruszysz w teren", [
       "Pobierz pakiet swojego regionu przez Wi-Fi: Europa zajmuje 100 MB, a Ameryka Północna 88 MB. W środku są model, ikony gatunków i mapa. Potem możesz wyłączyć internet."]),
     ("Do czego internet jest potrzebny", [
       ("ul", ["Do pobrania lub aktualizacji pakietu.",
               "Do rankingów, znajomych i wspólnych obserwacji. Są opcjonalne i domyślnie wyłączone.",
               "Do sprawdzenia zdjęcia w Google Lens lub Bing. Wysyłane jest wtedy tylko to jedno zdjęcie i tylko po naciśnięciu przycisku."])]),
     ("Czego spodziewać się po wynikach", [
       "Niektóre gatunki wyglądają niemal identycznie i żadna aplikacja nie rozróżni ich wszystkich na zdjęciu. Critterboard pokazuje, na ile jest pewny wyniku, a gdy się pomyli, możesz wskazać gatunek samodzielnie. Nie używaj go do oceny, czy owada można bezpiecznie dotknąć."]),
   ],
   faq=[("Czy aplikacja jest darmowa?", "Tak. Nie ma reklam, abonamentu ani zakupów w aplikacji, a kod jest otwarty na licencji MIT."),
        ("Czy muszę zakładać konto?", "Nie. Instalujesz aplikację, pobierasz pakiet i zaczynasz."),
        ("Jakie kraje obejmuje?", "Są dwa pakiety: Europa i Ameryka Północna. Kolejne regiony są w planach.")]),
 "de": dict(
   nav="Offline bestimmen",
   title="Insekten bestimmen ohne Internet – Critterboard-App",
   desc="Insekten per Foto bestimmen, auch ohne Netz. Die KI läuft auf dem Handy: kostenlos, Open Source, ohne Konto. Ab 1. Quartal 2027 für iOS und Android.",
   eyebrow="GANZ OHNE NETZ",
   h1="Insekten offline bestimmen.",
   lead="Die spannendsten Insekten sitzen oft dort, wo es keinen Empfang gibt. Critterboard bestimmt sie per Foto direkt auf dem Handy – im Wald, in den Bergen oder im Flugmodus.",
   sections=[
     ("Was ohne Verbindung funktioniert", [
       ("ul", ["<b>Bestimmung:</b> Foto machen und den Artnamen samt Trefferwahrscheinlichkeit bekommen.",
               "<b>Deine Sammlung:</b> Jeder Fund landet mit Artkarte im Dex: Lebensraum, Größe, Verbreitung und Nahrung.",
               "<b>Die Karte:</b> eine Offline-Karte von Europa oder Nordamerika mit einer Markierung für jeden Fund.",
               "<b>Das Spiel:</b> XP, Quests, Abzeichen und Serien."])]),
     ("Warum das offline geht", [
       "Critterboard lädt einmal ein kleines Bilderkennungsmodell herunter und führt es auf dem Handy aus. Das Foto muss nicht erst zu einem Server und zurück. Du wartest also nicht und lädst nichts hoch.",
       "Für jede Region gibt es ein Paket. Das Europa-Paket kennt 2.062 Arten, das Nordamerika-Paket 1.966: vor allem Insekten, dazu Spinnen und ihre Verwandten sowie Schnecken."]),
     ("Bevor du losziehst", [
       "Lade das Paket für deine Region im WLAN herunter: 100 MB für Europa oder 88 MB für Nordamerika. Darin stecken das Modell, die Arten-Icons und die Karte. Danach kannst du die Verbindung ausschalten."]),
     ("Wofür du doch Internet brauchst", [
       ("ul", ["Zum Herunterladen oder Aktualisieren eines Pakets.",
               "Für Ranglisten, Freunde und geteilte Funde. Das ist optional und standardmäßig aus.",
               "Für die Suche mit Google Lens oder Bing. Dabei wird nur dieses eine Foto gesendet, und nur wenn du auf die Schaltfläche tippst."])]),
     ("Was du von den Ergebnissen erwarten kannst", [
       "Manche Arten sehen fast gleich aus, und keine App kann sie alle anhand eines Fotos unterscheiden. Critterboard zeigt dir, wie sicher es sich ist. Liegt es daneben, kannst du die Art selbst eintragen. Verlass dich nicht darauf, um zu entscheiden, ob du ein Tier anfassen kannst."]),
   ],
   faq=[("Ist die App kostenlos?", "Ja. Es gibt keine Werbung, kein Abo und keine In-App-Käufe. Der Code ist Open Source unter MIT-Lizenz."),
        ("Brauche ich ein Konto?", "Nein. App installieren, Paket laden, loslegen."),
        ("Welche Länder werden abgedeckt?", "Es gibt zwei Pakete: Europa und Nordamerika. Weitere Regionen sind geplant.")]),
 "es": dict(
   nav="Identificar sin conexión",
   title="Identificar insectos sin conexión – app Critterboard",
   desc="Identifica insectos con una foto, incluso sin cobertura. La IA funciona en tu móvil: gratis y sin cuenta. En iOS y Android el primer trimestre de 2027.",
   eyebrow="SIN COBERTURA",
   h1="Identifica insectos sin internet.",
   lead="Los mejores bichos suelen estar donde no hay cobertura. Critterboard los identifica a partir de una foto en el propio móvil, así que funciona en el bosque, en la montaña o en modo avión.",
   sections=[
     ("Qué funciona sin conexión", [
       ("ul", ["<b>Identificación:</b> haces una foto y obtienes el nombre de la especie con su nivel de confianza.",
               "<b>Tu colección:</b> cada hallazgo entra en tu Dex con su ficha: hábitat, tamaño, distribución y dieta.",
               "<b>El mapa:</b> un mapa de Europa o Norteamérica sin conexión con un pin por cada hallazgo.",
               "<b>El juego:</b> XP, misiones, insignias y rachas."])]),
     ("Por qué funciona sin internet", [
       "Critterboard descarga una sola vez un pequeño modelo de reconocimiento de imágenes y lo ejecuta en el móvil. La foto no tiene que ir a un servidor y volver, así que no hay esperas ni nada que subir.",
       "Cada región tiene su paquete. El de Europa conoce 2062 especies y el de Norteamérica, 1966: sobre todo insectos, además de arañas y sus parientes, babosas y caracoles."]),
     ("Antes de salir", [
       "Descarga el paquete de tu región con wifi: 100 MB el de Europa u 88 MB el de Norteamérica. Incluye el modelo, los iconos de las especies y el mapa. Después puedes desconectarte."]),
     ("Para qué sí necesitas internet", [
       ("ul", ["Para descargar o actualizar un paquete.",
               "Para los rankings, los amigos y los avistamientos compartidos. Son opcionales y vienen desactivados.",
               "Para buscar una foto en Google Lens o Bing. Se envía solo esa foto, y solo cuando pulsas el botón."])]),
     ("Qué esperar de los resultados", [
       "Algunas especies son casi idénticas y ninguna app puede distinguirlas todas en una foto. Critterboard te muestra lo segura que está y, si se equivoca, puedes indicar tú la especie. No la uses para decidir si puedes tocar un bicho sin peligro."]),
   ],
   faq=[("¿Es gratis?", "Sí. No tiene anuncios, suscripciones ni compras dentro de la app, y el código es abierto con licencia MIT."),
        ("¿Necesito una cuenta?", "No. Instalas la app, descargas el paquete y empiezas."),
        ("¿Qué países cubre?", "Hay dos paquetes: Europa y Norteamérica. Habrá más regiones.")]),
},
}
