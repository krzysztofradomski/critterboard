"""Privacy and Terms copy for gen_site.py, per language.

Each page is (eyebrow, headline, updated-label, intro, [(title, [paragraph | ("ul", [items])])]).
Facts here must match the code: see docs/modules/backend-adapter.md and the worker schema.
"""
UPDATED = "2 October 2026"  # terms
PRIVACY_UPDATED = "2 January 2027"  # packs come from our own server; players can report and block

PRIVACY = {
"en": ("YOUR BUGS, YOURS TO KEEP", "Privacy, simply.", f"Last updated: {PRIVACY_UPDATED}",
 "Critterboard is a free bug-identification game. It has no accounts, advertising or purchases, and sends no usage statistics unless you turn them on. It works fully offline, and your collection is stored on your phone.",
 [
 ("On your phone", ["Your Dex, sightings, photos, settings and chat history are stored on your device. Identifying a bug runs on your phone. Chatting with the guides uses Apple Intelligence's on-device model, built into iOS (on iPhones that support it); what you type is not sent to us or to Apple. Photos you take or pick stay on your device unless you choose an online image search, or turn on “Help train the model” and share one (both described below). They stay on your device until you delete them or wipe the app's data. Your phone's own backup settings may also apply."]),
 ("Camera, photos and location", [
   "Critterboard asks for the camera and, if you choose, your photo library to identify a bug. This happens on your phone. If a photo you pick has a place saved in it, the app uses it to prefer species found there; that place is never sent.",
   "Location is optional. It centres your map and helps prefer nearby species. To show a place name, your phone's system location service may be asked to look up the address of your coordinates; that is handled by Apple under Apple's privacy policy. Your location is not sent to us unless you turn on “Share spotting locations”.",
 ]),
 ("Online features (off by default)", [
   "The network switch is off when you first open the app. Only if you turn it on does Critterboard talk to our server, which runs on Cloudflare. It then handles:",
   ("ul", [
     "A random anonymous ID created on your phone, plus a hash of a private device key (the key itself never leaves your phone).",
     "Your display name, your XP total, whether you appear on the leaderboard, and who you follow.",
     "Your caught species and when you caught them, so friends can see your activity.",
     "A country or region label and the exact catch location, only if you turn on “Share spotting locations”. Players nearby who turn on “Show others' sightings” see these catches on their map, with species and date but never your name. Turning sharing off deletes the stored locations. Showing others' sightings sends your location rounded to about 1 km to find them; it is not stored.",
   ]),
   "Your display name and XP are visible to other players only if you choose to appear on the leaderboard or if they follow you. Names are checked against a basic filter.",
   "You can block or report another player. We store whom you blocked or reported, the name they had then, the reason for a report and when. The other player is not told. Your blocks last until you undo them; deleting your online data also deletes your blocks, your reports and reports about you.",
   "For security, we briefly count login attempts by IP address (for about a minute) to limit abuse. Cloudflare, our hosting provider, also processes connection data such as your IP address to deliver the service; see Cloudflare's privacy policy.",
 ]),
 ("Online image search (optional)", [
   "If you tap Google Lens or Bing Visual Search on a photo in your Dex, Critterboard sends a resized copy of that selected photo directly to Google or Microsoft, respectively, and opens the results in your browser. The copy is re-encoded without the original EXIF/GPS metadata. Your other photos stay on your device.",
   "The selected provider processes the photo under its own privacy policy: <a href=\"https://policies.google.com/privacy\">Google</a> or <a href=\"https://privacy.microsoft.com/privacystatement\">Microsoft</a>. Critterboard does not host the photo or store a copy on its servers. This action requires an internet connection and is independent of the social Network switch and photo-sharing choices for model training; it happens only when you tap a search button.",
 ]),
 ("Help train the model (off by default)", ["If you turn this on in Brains (it needs the network switch), you can share a photo when you add a bug to your Dex, to train the next species model. Each photo can be held back. A shared photo is sent smaller and without its metadata (no location, no device details), together with the species, the model's guesses and where the bug is in the photo. It is shared under the CC BY 4.0 licence and credited with your in-app name. Photos are stored with Cloudflare. “Delete shared photos” in Brains removes all of them, and so does deleting your online data. Photos already used in a released model stay in that model."]),
 ("Downloads", ["Regional packs and the offline map are downloaded from our own storage at Cloudflare, or from GitHub in app versions up to 1.7.0. Like any download, those hosts can see your IP address and the file you request. We do not add any identifier to these requests."]),
 ("Usage statistics and errors (off by default)", [
   "If you turn on “Share usage statistics and errors” in Brains (it needs the network switch), the app sends statistics to <a href=\"https://maywind.app\">maywind.app</a>, a separate service run by Critterboard's developer on Cloudflare. We use them to see which parts of the app are used and to fix errors.",
   "It receives:",
   ("ul", [
     "When the app is opened and closed, which screens you visit and when a scan finishes.",
     "Errors: the type of error, its message with quoted text, links, file paths, email addresses and coordinates removed, and where in the code it happened.",
     "A random ID created when you turn this on, your system (iOS or Android), the app version and the time.",
     "Your country, worked out from your connection. Your IP address is used to deliver the data and limit abuse, and is not stored with the statistics.",
   ]),
   "It does not receive your name, photos, location on the map, chats or the species you find. The ID is not connected to your online profile or to any advertising ID, and we don't share or sell the statistics.",
   "When you turn it off, sending stops, anything not yet sent is dropped and the ID is deleted from your phone. “Delete my online data” does not remove statistics already sent: they carry only the random ID, so we can't tell which ones came from you. They are deleted automatically after 365 days. What stays is the random ID with the day it was first seen, the system, app version and country, so we can count how many people have used the app.",
 ]),
 ("Deleting your data", [
   "Local data: “Wipe everything” (Me → Help) removes your Dex, sightings, photos, settings and downloaded models from the phone, and gives the app a fresh anonymous ID. If you have data online, it deletes that first (and stops if it can't reach the server, so nothing is left behind). Removing the app removes the rest.",
   "Server data: if you used the online features, the data listed above is stored under your anonymous ID until you delete it. Go to Me → Brains and tap “Delete my online data”: it removes your profile, uploaded catches (with any locations), follows, ranking entry and feed from our server. Switching Network off asks whether to keep your profile (hidden from rankings) or delete it, and switching “Share spotting locations” off removes the coordinates stored with your catches. You can also email us and we will delete it for you.",
 ]),
 ("Your rights and contact", ["Depending on where you live, you may have the right to access, correct or delete the data we hold about you, or to object to its use. Email hello@critterboard.app and we will help. Support correspondence is kept while we resolve your request. Please send only what is needed."]),
 ("Changes", ["If this policy changes in a meaningful way, we will update the date above and, where it matters, tell you in the app."]),
 ]),
"pl": ("TWOJE OWADY, TWOJE", "Prywatność, po prostu.", "Ostatnia aktualizacja: 2 stycznia 2027",
 "Critterboard to darmowa gra do rozpoznawania owadów. Nie ma kont, reklam ani zakupów, a statystyki wysyła tylko wtedy, gdy je włączysz. Działa w pełni offline, a twoja kolekcja jest przechowywana na telefonie.",
 [
 ("Na twoim telefonie", ["Twój Dex, obserwacje, zdjęcia, ustawienia i historia czatu są przechowywane na urządzeniu. Rozpoznawanie owadów odbywa się na telefonie. Rozmowy z przewodnikami korzystają z modelu Apple Intelligence wbudowanego w iOS i działającego na telefonie (na iPhone'ach, które to obsługują); to, co wpiszesz, nie trafia ani do nas, ani do Apple. Zdjęcia, które robisz lub wybierasz, pozostają na urządzeniu, chyba że wybierzesz wyszukiwanie obrazem w internecie albo włączysz „Pomóż uczyć model” i udostępnisz zdjęcie (obie funkcje opisujemy niżej). Pozostają na urządzeniu, dopóki ich nie usuniesz lub nie wymażesz danych aplikacji. Mogą mieć zastosowanie także ustawienia kopii zapasowej twojego telefonu."]),
 ("Aparat, zdjęcia i lokalizacja", [
   "Critterboard prosi o dostęp do aparatu i, jeśli zechcesz, do biblioteki zdjęć, aby rozpoznać owada. Dzieje się to na telefonie. Jeśli w wybranym zdjęciu zapisano miejsce, aplikacja używa go, by wskazać najpierw gatunki z tamtej okolicy; nigdzie go nie wysyła.",
   "Lokalizacja jest opcjonalna. Wyśrodkowuje mapę i pomaga wskazać gatunki z okolicy. Aby pokazać nazwę miejsca, system telefonu może zostać poproszony o ustalenie adresu dla twoich współrzędnych; obsługuje to Apple zgodnie z własną polityką prywatności. Lokalizacja nie jest wysyłana do nas, chyba że włączysz „Udostępniaj miejsca obserwacji”.",
 ]),
 ("Funkcje online (domyślnie wyłączone)", [
   "Przełącznik sieci jest wyłączony przy pierwszym uruchomieniu. Dopiero po jego włączeniu Critterboard łączy się z naszym serwerem działającym na Cloudflare. Przetwarza on wtedy:",
   ("ul", [
     "Losowy anonimowy identyfikator utworzony na telefonie oraz skrót prywatnego klucza urządzenia (sam klucz nigdy nie opuszcza telefonu).",
     "Twoją wyświetlaną nazwę, sumę XP, informację, czy pojawiasz się w rankingu, oraz kogo obserwujesz.",
     "Złapane gatunki i czas złapania, aby znajomi mogli widzieć twoją aktywność.",
     "Etykietę kraju lub regionu i dokładną lokalizację złapania, wyłącznie jeśli włączysz „Udostępniaj miejsca obserwacji”. Gracze w pobliżu, którzy włączą „Pokazuj obserwacje innych”, widzą te złapania na mapie – z gatunkiem i datą, ale nigdy z twoją nazwą. Wyłączenie udostępniania usuwa zapisane lokalizacje. Pokazywanie obserwacji innych wysyła twoją lokalizację zaokrągloną do ok. 1 km, by je znaleźć; nie jest ona zapisywana.",
   ]),
   "Twoja nazwa i XP są widoczne dla innych graczy tylko wtedy, gdy zdecydujesz się pojawiać w rankingu lub gdy cię obserwują. Nazwy przechodzą podstawowy filtr.",
   "Możesz zablokować lub zgłosić innego gracza. Zapisujemy, kogo blokujesz lub zgłaszasz, nazwę z tamtej chwili, powód zgłoszenia i datę. Druga osoba się o tym nie dowiaduje. Blokada trwa, dopóki jej nie cofniesz; usunięcie danych online usuwa też twoje blokady, twoje zgłoszenia i zgłoszenia dotyczące ciebie.",
   "Dla bezpieczeństwa na krótko (ok. minuty) liczymy próby logowania według adresu IP, aby ograniczać nadużycia. Cloudflare, nasz dostawca hostingu, przetwarza też dane połączenia, takie jak adres IP, aby dostarczać usługę; zobacz politykę prywatności Cloudflare.",
 ]),
 ("Wyszukiwanie obrazem w internecie (opcjonalne)", [
   "Gdy stukniesz Google Lens lub Bing Visual Search przy zdjęciu w Dexie, Critterboard wysyła pomniejszoną kopię wyłącznie wybranego zdjęcia bezpośrednio do Google lub Microsoftu i otwiera wyniki w przeglądarce. Kopia jest zapisywana ponownie bez oryginalnych metadanych EXIF/GPS. Pozostałe zdjęcia zostają na urządzeniu.",
   "Wybrana firma przetwarza zdjęcie zgodnie ze swoją polityką prywatności: <a href=\"https://policies.google.com/privacy?hl=pl\">Google</a> lub <a href=\"https://privacy.microsoft.com/pl-pl/privacystatement\">Microsoft</a>. Critterboard nie udostępnia zdjęcia pod publicznym adresem ani nie przechowuje jego kopii na swoich serwerach. Ta funkcja wymaga połączenia z internetem i działa niezależnie od przełącznika sieci funkcji społecznościowych oraz zgody na udostępnianie zdjęć do nauki modelu. Zdjęcie jest wysyłane tylko po stuknięciu przycisku wyszukiwania.",
 ]),
 ("Pomóż uczyć model (domyślnie wyłączone)", ["Jeśli włączysz to w Mózgu (wymaga przełącznika sieci), dodając owada do Dexa, możesz udostępnić jego zdjęcie do nauki kolejnego modelu. Każde zdjęcie możesz zatrzymać. Udostępnione zdjęcie jest wysyłane mniejsze i bez metadanych (bez lokalizacji i danych urządzenia), razem z gatunkiem, podpowiedziami modelu i miejscem owada na zdjęciu. Jest udostępniane na licencji CC BY 4.0, podpisane twoim imieniem z aplikacji. Zdjęcia są przechowywane w Cloudflare. „Usuń udostępnione” w Mózgu usuwa wszystkie, tak samo jak usunięcie danych online. Zdjęcia użyte już w wydanym modelu zostają w tym modelu."]),
 ("Pobieranie plików", ["Pakiety regionalne i mapa offline są pobierane z naszego magazynu plików w Cloudflare, a w wersjach aplikacji do 1.7.0 z GitHuba. Jak przy każdym pobieraniu, te serwisy widzą twój adres IP i żądany plik. Do tych żądań nie dodajemy żadnego identyfikatora."]),
 ("Statystyki i błędy (domyślnie wyłączone)", [
   "Jeśli włączysz „Wysyłaj statystyki i błędy” w Mózgu (wymaga przełącznika sieci), aplikacja będzie wysyłać statystyki do <a href=\"https://maywind.app\">maywind.app</a>, osobnej usługi prowadzonej przez twórcę Critterboard na Cloudflare. Dzięki nim wiemy, z których części aplikacji się korzysta, i możemy naprawiać błędy.",
   "Trafiają tam:",
   ("ul", [
     "Informacje o tym, kiedy aplikacja jest otwierana i zamykana, które ekrany otwierasz i kiedy kończy się skan.",
     "Błędy: rodzaj błędu, jego komunikat bez cytowanego tekstu, linków, ścieżek plików, adresów e-mail i współrzędnych oraz miejsce w kodzie, w którym wystąpił.",
     "Losowy identyfikator utworzony przy włączeniu tej opcji, system (iOS lub Android), wersja aplikacji i czas.",
     "Kraj ustalony na podstawie połączenia. Adres IP służy do przesłania danych i ograniczania nadużyć; nie jest zapisywany razem ze statystykami.",
   ]),
   "Nie trafiają tam twoja nazwa, zdjęcia, położenie na mapie, rozmowy ani znalezione gatunki. Identyfikator nie jest powiązany z twoim profilem online ani z żadnym identyfikatorem reklamowym, a statystyk nikomu nie udostępniamy ani nie sprzedajemy.",
   "Gdy wyłączysz tę opcję, wysyłanie ustaje, niewysłane dane są usuwane, a identyfikator znika z telefonu. „Usuń moje dane online” nie usuwa statystyk, które już wysłano: mają tylko losowy identyfikator, więc nie wiemy, które pochodzą od ciebie. Są automatycznie usuwane po 365 dniach. Zostaje losowy identyfikator z datą pierwszego pojawienia się, systemem, wersją aplikacji i krajem, abyśmy mogli policzyć, ile osób korzystało z aplikacji.",
 ]),
 ("Usuwanie danych", [
   "Dane lokalne: „Wymaż wszystko” (Ja → Pomoc) usuwa z telefonu dex, obserwacje, zdjęcia, ustawienia i pobrane modele oraz nadaje aplikacji nowy anonimowy identyfikator. Jeśli masz dane online, najpierw je usuwa (i przerywa, jeśli nie ma połączenia z serwerem, żeby nic nie zostało). Usunięcie aplikacji usuwa resztę.",
   "Dane na serwerze: jeśli korzystałeś z funkcji online, wymienione wyżej dane są przechowywane pod twoim anonimowym identyfikatorem, dopóki ich nie usuniesz. Wejdź w Ja → Mózg i dotknij „Usuń moje dane online”: usuwa to z naszego serwera twój profil, wysłane złapania (wraz z lokalizacjami), obserwowanych, wpis w rankingu i feed. Wyłączenie sieci pyta, czy zachować profil (ukryty w rankingach), czy go usunąć, a wyłączenie „Udostępniaj miejsca obserwacji” usuwa współrzędne zapisane przy złapaniach. Możesz też napisać do nas, a usuniemy dane za ciebie.",
 ]),
 ("Twoje prawa i kontakt", ["W zależności od miejsca zamieszkania możesz mieć prawo dostępu do danych, które o tobie przechowujemy, ich poprawiania, usunięcia lub sprzeciwu wobec ich wykorzystania. Napisz na hello@critterboard.app, a pomożemy. Korespondencję przechowujemy do czasu załatwienia sprawy. Prosimy o przesyłanie tylko tego, co potrzebne."]),
 ("Zmiany", ["Jeśli polityka istotnie się zmieni, zaktualizujemy datę powyżej i, gdy to ważne, poinformujemy cię w aplikacji."]),
 ]),
"de": ("DEINE INSEKTEN, DEINE DATEN", "Datenschutz, einfach erklärt.", "Zuletzt aktualisiert: 2. Januar 2027",
 "Critterboard ist ein kostenloses Spiel zum Bestimmen von Insekten. Es gibt keine Konten, keine Werbung und keine Käufe, und Nutzungsstatistiken sendet es nur, wenn du sie einschaltest. Es funktioniert komplett offline, und deine Sammlung liegt auf deinem Telefon.",
 [
 ("Auf deinem Telefon", ["Dein Dex, Sichtungen, Fotos, Einstellungen und Chatverlauf werden auf deinem Gerät gespeichert. Die Bestimmung eines Insekts läuft auf deinem Telefon. Der Chat mit den Guides nutzt das in iOS integrierte On-Device-Modell von Apple Intelligence (auf iPhones, die es unterstützen); was du tippst, geht weder an uns noch an Apple. Fotos, die du aufnimmst oder auswählst, bleiben auf deinem Gerät, außer du nutzt die Online-Bildersuche oder schaltest „Hilf, das Modell zu trainieren“ ein und teilst ein Foto (beides unten beschrieben). Sie bleiben auf deinem Gerät, bis du sie löschst oder die App-Daten löschst. Auch die Backup-Einstellungen deines Telefons können gelten."]),
 ("Kamera, Fotos und Standort", [
   "Critterboard fragt nach der Kamera und, wenn du willst, nach deiner Fotomediathek, um ein Insekt zu bestimmen. Das passiert auf deinem Telefon. Ist in einem gewählten Foto ein Ort gespeichert, nutzt die App ihn, um Arten von dort zu bevorzugen; gesendet wird er nicht.",
   "Der Standort ist optional. Er zentriert deine Karte und hilft, Arten in der Nähe zu bevorzugen. Um einen Ortsnamen anzuzeigen, kann der Standortdienst deines Telefons die Adresse zu deinen Koordinaten nachschlagen; das übernimmt Apple nach der eigenen Datenschutzerklärung. Dein Standort wird nicht an uns gesendet, es sei denn, du aktivierst „Sichtungsorte teilen“.",
 ]),
 ("Online-Funktionen (standardmäßig aus)", [
   "Der Netzwerkschalter ist beim ersten Start aus. Erst wenn du ihn einschaltest, verbindet sich Critterboard mit unserem Server, der bei Cloudflare läuft. Er verarbeitet dann:",
   ("ul", [
     "Eine zufällige anonyme ID, die auf deinem Telefon erzeugt wird, sowie einen Hash eines privaten Geräteschlüssels (der Schlüssel selbst verlässt dein Telefon nie).",
     "Deinen Anzeigenamen, deine XP-Summe, ob du in der Rangliste erscheinst, und wem du folgst.",
     "Deine gefangenen Arten und wann du sie gefangen hast, damit Freunde deine Aktivität sehen können.",
     "Ein Länder- oder Regionskennzeichen und den genauen Fangort, nur wenn du „Sichtungsorte teilen“ einschaltest. Spieler in der Nähe, die „Sichtungen anderer zeigen“ einschalten, sehen diese Fänge auf ihrer Karte, mit Art und Datum, aber nie mit deinem Namen. Wenn du das Teilen ausschaltest, werden die gespeicherten Orte gelöscht. Sichtungen anderer zu zeigen sendet deinen Standort, auf etwa 1 km gerundet, um sie zu finden; er wird nicht gespeichert.",
   ]),
   "Dein Anzeigename und deine XP sind für andere Spieler nur sichtbar, wenn du in der Rangliste erscheinen willst oder sie dir folgen. Namen werden mit einem einfachen Filter geprüft.",
   "Du kannst andere Spieler blockieren oder melden. Wir speichern, wen du blockiert oder gemeldet hast, den damaligen Namen, den Grund einer Meldung und den Zeitpunkt. Die andere Person erfährt davon nichts. Blockierungen gelten, bis du sie aufhebst; mit deinen Online-Daten werden auch deine Blockierungen, deine Meldungen und Meldungen über dich gelöscht.",
   "Zur Sicherheit zählen wir Anmeldeversuche kurz (etwa eine Minute) nach IP-Adresse, um Missbrauch zu begrenzen. Cloudflare, unser Hosting-Anbieter, verarbeitet außerdem Verbindungsdaten wie deine IP-Adresse, um den Dienst auszuliefern; siehe die Datenschutzerklärung von Cloudflare.",
 ]),
 ("Online-Bildersuche (optional)", [
   "Wenn du bei einem Foto in deinem Dex auf Google Lens oder Bing Visual Search tippst, sendet Critterboard eine verkleinerte Kopie nur dieses Fotos direkt an Google beziehungsweise Microsoft und öffnet die Ergebnisse im Browser. Die Kopie wird ohne die ursprünglichen EXIF/GPS-Metadaten neu kodiert. Deine anderen Fotos bleiben auf deinem Gerät.",
   "Der gewählte Anbieter verarbeitet das Foto gemäß seiner eigenen Datenschutzerklärung: <a href=\"https://policies.google.com/privacy?hl=de\">Google</a> oder <a href=\"https://privacy.microsoft.com/de-de/privacystatement\">Microsoft</a>. Critterboard hostet das Foto nicht und speichert keine Kopie auf seinen Servern. Diese Funktion braucht eine Internetverbindung und ist unabhängig vom Netzwerk-Schalter für soziale Funktionen und von deiner Entscheidung zur Freigabe von Trainingsfotos. Das Foto wird nur gesendet, wenn du auf eine Suchschaltfläche tippst.",
 ]),
 ("Hilf, das Modell zu trainieren (standardmäßig aus)", ["Wenn du das im Hirn einschaltest (braucht den Netzwerk-Schalter), kannst du beim Hinzufügen eines Insekts zum Dex sein Foto teilen, um das nächste Artenmodell zu trainieren. Jedes Foto kannst du zurückhalten. Ein geteiltes Foto wird kleiner und ohne Metadaten gesendet (kein Standort, keine Gerätedaten), zusammen mit der Art, den Vermutungen des Modells und der Position des Insekts im Bild. Es steht unter der Lizenz CC BY 4.0 und wird mit deinem App-Namen genannt. Fotos werden bei Cloudflare gespeichert. „Geteilte Fotos löschen“ im Hirn entfernt alle, ebenso das Löschen deiner Online-Daten. Fotos, die schon in einem veröffentlichten Modell stecken, bleiben darin."]),
 ("Downloads", ["Regionalpakete und die Offline-Karte werden aus unserem eigenen Speicher bei Cloudflare geladen, in App-Versionen bis 1.7.0 von GitHub. Wie bei jedem Download sehen diese Hosts deine IP-Adresse und die angeforderte Datei. Wir fügen diesen Anfragen keine Kennung hinzu."]),
 ("Nutzungsstatistik und Fehler (standardmäßig aus)", [
   "Wenn du im Hirn „Nutzungsstatistik und Fehler senden“ einschaltest (dafür muss das Netzwerk an sein), sendet die App Statistiken an <a href=\"https://maywind.app\">maywind.app</a>, einen eigenen Dienst des Critterboard-Entwicklers, der auf Cloudflare läuft. So sehen wir, welche Teile der App genutzt werden, und können Fehler beheben.",
   "Gesendet werden:",
   ("ul", [
     "Wann die App geöffnet und geschlossen wird, welche Bildschirme du aufrufst und wann ein Scan fertig ist.",
     "Fehler: die Art des Fehlers, die Meldung ohne zitierten Text, Links, Dateipfade, E-Mail-Adressen und Koordinaten sowie die Stelle im Code.",
     "Eine zufällige ID, die beim Einschalten entsteht, dein System (iOS oder Android), die App-Version und die Uhrzeit.",
     "Dein Land, das aus der Verbindung ermittelt wird. Deine IP-Adresse dient der Übertragung und dem Schutz vor Missbrauch und wird nicht mit den Statistiken gespeichert.",
   ]),
   "Nicht gesendet werden dein Name, Fotos, dein Standort auf der Karte, Chats und die Arten, die du findest. Die ID ist weder mit deinem Online-Profil noch mit einer Werbe-ID verknüpft. Wir geben die Statistiken nicht weiter und verkaufen sie nicht.",
   "Wenn du das ausschaltest, wird nichts mehr gesendet, noch nicht Gesendetes wird verworfen und die ID von deinem Telefon gelöscht. „Meine Online-Daten löschen“ entfernt bereits gesendete Statistiken nicht: Sie tragen nur die zufällige ID, deshalb können wir nicht erkennen, welche von dir stammen. Nach 365 Tagen werden sie automatisch gelöscht. Erhalten bleibt die zufällige ID mit dem Tag, an dem sie zum ersten Mal auftauchte, dem System, der App-Version und dem Land, damit wir zählen können, wie viele Menschen die App genutzt haben.",
 ]),
 ("Deine Daten löschen", [
   "Lokale Daten: „Alles löschen“ (Ich → Hilfe) entfernt Dex, Sichtungen, Fotos, Einstellungen und geladene Modelle vom Telefon und gibt der App eine neue anonyme ID. Hast du Daten online, löscht es diese zuerst (und bricht ab, wenn der Server nicht erreichbar ist, damit nichts zurückbleibt). Wenn du die App löschst, verschwindet der Rest.",
   "Serverdaten: Wenn du die Online-Funktionen genutzt hast, liegen die oben genannten Daten unter deiner anonymen ID, bis du sie löschst. Gehe zu Ich → Hirn und tippe auf „Meine Online-Daten löschen“: Das entfernt Profil, hochgeladene Fänge (mit Orten), Follows, Ranglisteneintrag und Feed von unserem Server. Beim Ausschalten des Netzwerks wirst du gefragt, ob dein Profil bleiben (in Ranglisten versteckt) oder gelöscht werden soll, und das Ausschalten von „Sichtungsorte teilen“ entfernt die bei Fängen gespeicherten Koordinaten. Du kannst uns auch schreiben, dann löschen wir es für dich.",
 ]),
 ("Deine Rechte und Kontakt", ["Je nachdem, wo du lebst, hast du möglicherweise das Recht auf Auskunft, Berichtigung oder Löschung der über dich gespeicherten Daten oder auf Widerspruch gegen ihre Nutzung. Schreibe an hello@critterboard.app, wir helfen dir. Korrespondenz bewahren wir auf, bis dein Anliegen geklärt ist. Bitte sende nur, was nötig ist."]),
 ("Änderungen", ["Wenn sich diese Erklärung wesentlich ändert, aktualisieren wir das Datum oben und informieren dich, wo es wichtig ist, in der App."]),
 ]),
"es": ("TUS BICHOS, TUYOS", "Privacidad, sin rodeos.", "Última actualización: 2 de enero de 2027",
 "Critterboard es un juego gratuito para identificar bichos. No tiene cuentas, publicidad ni compras, y solo envía estadísticas de uso si tú lo activas. Funciona totalmente sin conexión y tu colección se guarda en tu teléfono.",
 [
 ("En tu teléfono", ["Tu Dex, avistamientos, fotos, ajustes e historial de chat se guardan en tu dispositivo. Identificar un bicho ocurre en tu teléfono. Charlar con las guías usa el modelo en el dispositivo de Apple Intelligence, integrado en iOS (en los iPhone que lo admiten); lo que escribes no se envía ni a nosotros ni a Apple. Las fotos que haces o eliges permanecen en tu dispositivo, salvo que uses la búsqueda de imágenes en línea o actives «Ayuda a entrenar el modelo» y compartas una (ambas funciones se describen abajo). Permanecen en tu dispositivo hasta que las borres o borres los datos de la app. También pueden aplicarse los ajustes de copia de seguridad de tu teléfono."]),
 ("Cámara, fotos y ubicación", [
   "Critterboard pide acceso a la cámara y, si quieres, a tu fototeca para identificar un bicho. Esto ocurre en tu teléfono. Si la foto que eliges tiene un lugar guardado, la app lo usa para priorizar las especies de allí; ese lugar no se envía.",
   "La ubicación es opcional. Centra tu mapa y ayuda a priorizar especies cercanas. Para mostrar el nombre de un lugar, se puede pedir al servicio de ubicación del sistema que busque la dirección de tus coordenadas; lo gestiona Apple según su política de privacidad. Tu ubicación no se nos envía salvo que actives «Compartir ubicaciones de avistamientos».",
 ]),
 ("Funciones en línea (desactivadas por defecto)", [
   "El interruptor de red está apagado cuando abres la app por primera vez. Solo si lo activas Critterboard se comunica con nuestro servidor, que funciona en Cloudflare. Entonces trata:",
   ("ul", [
     "Un ID anónimo aleatorio creado en tu teléfono y un hash de una clave privada del dispositivo (la clave en sí nunca sale de tu teléfono).",
     "Tu nombre visible, tu total de XP, si apareces en el ranking y a quién sigues.",
     "Las especies que capturas y cuándo, para que tus amigos vean tu actividad.",
     "Una etiqueta de país o región y la ubicación exacta de la captura, solo si activas «Compartir ubicaciones de avistamientos». Los jugadores cercanos que activen «Mostrar avistamientos de otros» ven estas capturas en su mapa, con especie y fecha pero nunca tu nombre. Al desactivar el uso compartido se borran las ubicaciones guardadas. Mostrar avistamientos de otros envía tu ubicación redondeada a 1 km aprox. para encontrarlos; no se guarda.",
   ]),
   "Tu nombre y tu XP solo son visibles para otros jugadores si decides aparecer en el ranking o si te siguen. Los nombres pasan por un filtro básico.",
   "Puedes bloquear o denunciar a otro jugador. Guardamos a quién bloqueas o denuncias, el nombre que tenía entonces, el motivo de la denuncia y la fecha. La otra persona no recibe ningún aviso. Los bloqueos duran hasta que los quites; al borrar tus datos en línea se borran también tus bloqueos, tus denuncias y las denuncias sobre ti.",
   "Por seguridad, contamos brevemente (alrededor de un minuto) los intentos de inicio de sesión por dirección IP para limitar abusos. Cloudflare, nuestro proveedor de alojamiento, también procesa datos de conexión como tu dirección IP para prestar el servicio; consulta su política de privacidad.",
 ]),
 ("Búsqueda de imágenes en línea (opcional)", [
   "Si tocas Google Lens o Bing Visual Search junto a una foto de tu Dex, Critterboard envía una copia de tamaño reducido únicamente de esa foto directamente a Google o Microsoft, respectivamente, y abre los resultados en el navegador. La copia se vuelve a codificar sin los metadatos EXIF/GPS originales. Las demás fotos permanecen en tu dispositivo.",
   "El proveedor elegido procesa la foto según su propia política de privacidad: <a href=\"https://policies.google.com/privacy?hl=es\">Google</a> o <a href=\"https://privacy.microsoft.com/es-es/privacystatement\">Microsoft</a>. Critterboard no aloja la foto ni guarda una copia en sus servidores. Esta función necesita conexión a internet y es independiente del interruptor de red para las funciones sociales y de tus opciones para compartir fotos de entrenamiento. La foto solo se envía cuando tocas un botón de búsqueda.",
 ]),
 ("Ayuda a entrenar el modelo (desactivado por defecto)", ["Si lo activas en Cerebro (necesita el interruptor de red), al añadir un bicho a tu Dex puedes compartir su foto para entrenar el próximo modelo de especies. Puedes guardarte cualquier foto. Una foto compartida se envía más pequeña y sin metadatos (sin ubicación ni datos del dispositivo), junto con la especie, lo que creyó el modelo y dónde está el bicho en la foto. Se comparte con licencia CC BY 4.0 y con tu nombre de la app como crédito. Las fotos se guardan en Cloudflare. «Borrar fotos compartidas» en Cerebro las quita todas, igual que borrar tus datos en línea. Las fotos ya usadas en un modelo publicado se quedan en ese modelo."]),
 ("Descargas", ["Los packs regionales y el mapa sin conexión se descargan de nuestro propio almacenamiento en Cloudflare, o de GitHub en las versiones de la app hasta la 1.7.0. Como en cualquier descarga, esos servidores ven tu dirección IP y el archivo que pides. No añadimos ningún identificador a esas peticiones."]),
 ("Estadísticas de uso y errores (desactivado por defecto)", [
   "Si activas «Enviar estadísticas de uso y errores» en Cerebro (necesita el interruptor de red), la app envía estadísticas a <a href=\"https://maywind.app\">maywind.app</a>, un servicio aparte que gestiona el desarrollador de Critterboard en Cloudflare. Nos sirven para saber qué partes de la app se usan y para corregir errores.",
   "Recibe:",
   ("ul", [
     "Cuándo se abre y se cierra la app, qué pantallas visitas y cuándo termina un escaneo.",
     "Errores: el tipo de error, su mensaje sin textos entre comillas, enlaces, rutas de archivos, correos ni coordenadas, y en qué parte del código ocurrió.",
     "Un identificador aleatorio que se crea al activar esta opción, tu sistema (iOS o Android), la versión de la app y la hora.",
     "Tu país, que se deduce de la conexión. Tu dirección IP se usa para transmitir los datos y limitar abusos, y no se guarda con las estadísticas.",
   ]),
   "No recibe tu nombre, tus fotos, tu ubicación en el mapa, tus chats ni las especies que encuentras. El identificador no está vinculado a tu perfil en línea ni a ningún identificador publicitario, y no compartimos ni vendemos las estadísticas.",
   "Al desactivarlo, la app deja de enviar datos, descarta lo que quedara pendiente y borra el identificador del teléfono. «Borrar mis datos en línea» no elimina las estadísticas ya enviadas: solo llevan el identificador aleatorio, así que no podemos saber cuáles son tuyas. Se eliminan automáticamente a los 365 días. Se conserva el identificador aleatorio con el día en que apareció por primera vez, el sistema, la versión de la app y el país, para poder contar cuántas personas han usado la app.",
 ]),
 ("Borrar tus datos", [
   "Datos locales: «Borrar todo» (Yo → Ayuda) elimina de tu teléfono el Dex, avistamientos, fotos, ajustes y modelos descargados, y da a la app un ID anónimo nuevo. Si tienes datos en línea, los borra primero (y se detiene si no hay conexión con el servidor, para que no quede nada). Al desinstalar la app desaparece el resto.",
   "Datos en el servidor: si usaste las funciones en línea, los datos indicados arriba se guardan bajo tu ID anónimo hasta que los borres. Ve a Yo → Cerebro y toca «Borrar mis datos en línea»: elimina de nuestro servidor tu perfil, las capturas subidas (con sus ubicaciones), a quién sigues, tu entrada en el ranking y tu feed. Al desactivar la red se te pregunta si conservar tu perfil (oculto en los rankings) o borrarlo, y al desactivar «Compartir ubicaciones de avistamientos» se eliminan las coordenadas guardadas con tus capturas. También puedes escribirnos y los borraremos por ti.",
 ]),
 ("Tus derechos y contacto", ["Según dónde vivas, puedes tener derecho a acceder a los datos que guardamos sobre ti, corregirlos, borrarlos u oponerte a su uso. Escribe a hello@critterboard.app y te ayudaremos. Conservamos la correspondencia mientras resolvemos tu solicitud. Envía solo lo necesario."]),
 ("Cambios", ["Si esta política cambia de forma importante, actualizaremos la fecha de arriba y, cuando importe, te lo diremos en la app."]),
 ]),
}

TERMS = {
"en": ("A LITTLE ROOM TO HUNT", "Terms of use.", f"Last updated: {UPDATED}",
 "These terms apply to the Critterboard app and its website. By using them you agree to use them responsibly and in line with the law.",
 [
 ("Using Critterboard", ["Critterboard is free for personal, non-commercial use. Do not try to disrupt the app, its servers or its hosting, cheat the leaderboard, or use it to harm or harass others."]),
 ("Identifications are a best guess", ["The app identifies insects with a model on your phone. Results can be wrong. Do not rely on them for anything that matters, such as deciding whether an insect is safe to touch, eat near or handle, or whether a plant or home is affected by a pest. Keep a safe distance from stinging or biting insects, and respect private property and protected areas when you go looking."]),
 ("Your content and name", ["The display name you choose and the catches you publish are shown to other players when you use the online features. Pick a name that is not offensive or misleading. We may remove names or restrict online access for abuse. You are responsible for any file you export or share."]),
 ("Your data", ["Your collection is stored on your phone. Back up what matters to you; local data can be lost if you wipe or remove the app. See the Privacy page for details."]),
 ("Open source and data sources", ["The app's code is open source under the MIT licence. On-device models, species data and photos come from third parties under their own licences, listed in the app under Me → Brains (credits and open-source libraries)."]),
 ("The App Store version", ["Unless the App Store listing provides a custom agreement, the iOS app is licensed to you under Apple's standard end-user licence agreement."]),
 ("Availability and changes", ["We may update, pause or retire features, packs, the online service or these terms as the project develops. Continuing to use the app after an update means you accept the updated terms."]),
 ("No warranty", ["The app is provided as available. To the fullest extent permitted by law, we give no guarantee that it will always be available, error-free or suitable for a particular purpose, and we are not liable for losses arising from its use, including from an incorrect identification."]),
 ("Questions", ["Email hello@critterboard.app with questions about these terms or the app."]),
 ]),
"pl": ("TROCHĘ MIEJSCA NA ŁOWY", "Warunki korzystania.", "Ostatnia aktualizacja: 2 października 2026",
 "Te warunki dotyczą aplikacji Critterboard i jej strony internetowej. Korzystając z nich, zgadzasz się używać ich odpowiedzialnie i zgodnie z prawem.",
 [
 ("Korzystanie z Critterboard", ["Critterboard jest darmowy do użytku osobistego i niekomercyjnego. Nie próbuj zakłócać działania aplikacji, jej serwerów ani hostingu, oszukiwać w rankingu ani używać jej do krzywdzenia lub nękania innych."]),
 ("Rozpoznanie to najlepsze przypuszczenie", ["Aplikacja rozpoznaje owady modelem działającym na telefonie. Wyniki mogą być błędne. Nie polegaj na nich w sprawach, które mają znaczenie, np. przy ocenie, czy owada można bezpiecznie dotykać, czy zagraża roślinom lub domowi. Zachowuj bezpieczną odległość od owadów żądlących lub gryzących oraz szanuj teren prywatny i obszary chronione podczas poszukiwań."]),
 ("Twoje treści i nazwa", ["Wybrana przez ciebie nazwa i publikowane złapania są widoczne dla innych graczy, gdy korzystasz z funkcji online. Wybierz nazwę, która nie jest obraźliwa ani wprowadzająca w błąd. Możemy usuwać nazwy lub ograniczać dostęp online w razie nadużyć. Odpowiadasz za każdy plik, który eksportujesz lub udostępniasz."]),
 ("Twoje dane", ["Twoja kolekcja jest przechowywana na telefonie. Rób kopie tego, co ważne; dane lokalne mogą zniknąć po wymazaniu lub usunięciu aplikacji. Szczegóły na stronie Prywatność."]),
 ("Otwarte oprogramowanie i źródła danych", ["Kod aplikacji jest otwarty na licencji MIT. Modele na urządzeniu, dane o gatunkach i zdjęcia pochodzą od podmiotów trzecich na ich licencjach, wymienionych w aplikacji w Ja → Mózg (twórcy i biblioteki open source)."]),
 ("Wersja z App Store", ["O ile oferta w App Store nie przewiduje odrębnej umowy, aplikacja na iOS jest licencjonowana na standardowej umowie licencyjnej użytkownika końcowego Apple."]),
 ("Dostępność i zmiany", ["Możemy aktualizować, wstrzymywać lub wycofywać funkcje, pakiety, usługę online albo te warunki wraz z rozwojem projektu. Dalsze korzystanie z aplikacji po aktualizacji oznacza akceptację zmienionych warunków."]),
 ("Brak gwarancji", ["Aplikacja jest udostępniana w stanie, w jakim jest. W najszerszym zakresie dozwolonym przez prawo nie gwarantujemy, że będzie zawsze dostępna, wolna od błędów ani odpowiednia do konkretnego celu, i nie odpowiadamy za straty wynikające z jej używania, w tym z błędnego rozpoznania."]),
 ("Pytania", ["Pytania o te warunki lub aplikację wysyłaj na hello@critterboard.app."]),
 ]),
"de": ("PLATZ ZUM ENTDECKEN", "Nutzungsbedingungen.", "Zuletzt aktualisiert: 2. Oktober 2026",
 "Diese Bedingungen gelten für die App Critterboard und ihre Website. Mit der Nutzung erklärst du dich einverstanden, sie verantwortungsvoll und im Einklang mit dem Gesetz zu nutzen.",
 [
 ("Critterboard nutzen", ["Critterboard ist kostenlos für den persönlichen, nichtkommerziellen Gebrauch. Versuche nicht, die App, ihre Server oder ihr Hosting zu stören, die Rangliste zu manipulieren oder die App zu nutzen, um andere zu schädigen oder zu belästigen."]),
 ("Bestimmungen sind Schätzungen", ["Die App bestimmt Insekten mit einem Modell auf deinem Telefon. Ergebnisse können falsch sein. Verlasse dich nicht darauf, wenn es darauf ankommt, etwa bei der Frage, ob ein Insekt gefahrlos berührt werden kann oder ob eine Pflanze oder ein Haus von einem Schädling betroffen ist. Halte Abstand zu stechenden oder beißenden Insekten und respektiere Privatgrundstücke und Schutzgebiete bei der Suche."]),
 ("Deine Inhalte und dein Name", ["Der von dir gewählte Anzeigename und die von dir veröffentlichten Fänge sind für andere Spieler sichtbar, wenn du die Online-Funktionen nutzt. Wähle einen Namen, der nicht beleidigend oder irreführend ist. Bei Missbrauch können wir Namen entfernen oder den Online-Zugang einschränken. Für Dateien, die du exportierst oder teilst, bist du selbst verantwortlich."]),
 ("Deine Daten", ["Deine Sammlung liegt auf deinem Telefon. Sichere, was dir wichtig ist; lokale Daten können verloren gehen, wenn du sie löschst oder die App entfernst. Details stehen auf der Seite Datenschutz."]),
 ("Open Source und Datenquellen", ["Der Code der App ist Open Source unter der MIT-Lizenz. Modelle auf dem Gerät, Artendaten und Fotos stammen von Dritten unter deren eigenen Lizenzen, die in der App unter Ich → Hirn (Credits und Open-Source-Bibliotheken) aufgeführt sind."]),
 ("Die App-Store-Version", ["Sofern die App-Store-Seite keine eigene Vereinbarung enthält, wird dir die iOS-App unter Apples standardmäßigem Endnutzer-Lizenzvertrag lizenziert."]),
 ("Verfügbarkeit und Änderungen", ["Wir können Funktionen, Pakete, den Online-Dienst oder diese Bedingungen im Lauf des Projekts aktualisieren, pausieren oder einstellen. Wenn du die App nach einer Aktualisierung weiter nutzt, akzeptierst du die geänderten Bedingungen."]),
 ("Keine Gewährleistung", ["Die App wird so bereitgestellt, wie sie verfügbar ist. Soweit gesetzlich zulässig, übernehmen wir keine Garantie dafür, dass sie immer verfügbar, fehlerfrei oder für einen bestimmten Zweck geeignet ist, und haften nicht für Verluste aus ihrer Nutzung, auch nicht aus einer falschen Bestimmung."]),
 ("Fragen", ["Fragen zu diesen Bedingungen oder zur App schickst du an hello@critterboard.app."]),
 ]),
"es": ("UN POCO DE ESPACIO PARA CAZAR", "Términos de uso.", "Última actualización: 2 de octubre de 2026",
 "Estos términos se aplican a la app Critterboard y a su sitio web. Al usarlos aceptas hacerlo con responsabilidad y conforme a la ley.",
 [
 ("Usar Critterboard", ["Critterboard es gratuito para uso personal y no comercial. No intentes perturbar la app, sus servidores o su alojamiento, hacer trampas en el ranking ni usarla para dañar o acosar a otros."]),
 ("Las identificaciones son una estimación", ["La app identifica insectos con un modelo en tu teléfono. Los resultados pueden ser erróneos. No te fíes de ellos para nada importante, como decidir si un insecto es seguro de tocar o si una planta o una casa están afectadas por una plaga. Mantén la distancia con insectos que pican o muerden, y respeta la propiedad privada y las zonas protegidas cuando salgas a buscar."]),
 ("Tu contenido y tu nombre", ["El nombre visible que elijas y las capturas que publiques se muestran a otros jugadores cuando usas las funciones en línea. Elige un nombre que no sea ofensivo ni engañoso. Podemos eliminar nombres o restringir el acceso en línea por abuso. Eres responsable de cualquier archivo que exportes o compartas."]),
 ("Tus datos", ["Tu colección se guarda en tu teléfono. Haz copias de lo que te importe; los datos locales pueden perderse si borras o desinstalas la app. Consulta la página de Privacidad para más detalles."]),
 ("Código abierto y fuentes de datos", ["El código de la app es de código abierto con licencia MIT. Los modelos del dispositivo, los datos de especies y las fotos proceden de terceros con sus propias licencias, que aparecen en la app en Yo → Cerebro (créditos y bibliotecas de código abierto)."]),
 ("La versión de App Store", ["Salvo que la ficha de App Store incluya un acuerdo propio, la app para iOS se licencia bajo el contrato de licencia de usuario final estándar de Apple."]),
 ("Disponibilidad y cambios", ["Podemos actualizar, pausar o retirar funciones, packs, el servicio en línea o estos términos a medida que avanza el proyecto. Seguir usando la app tras una actualización significa que aceptas los términos actualizados."]),
 ("Sin garantía", ["La app se ofrece tal como está disponible. En la máxima medida que permita la ley, no garantizamos que esté siempre disponible, libre de errores o sea adecuada para un fin concreto, y no respondemos de pérdidas derivadas de su uso, incluidas las causadas por una identificación incorrecta."]),
 ("Preguntas", ["Escribe a hello@critterboard.app con preguntas sobre estos términos o la app."]),
 ]),
}
