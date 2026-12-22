# Smooth Zoom

<p align="center"><img src="icons/smoothzoom.png" width="128" alt="Smooth Zoom"></p>

[English](README.md)

Lupa ekranowa dla GNOME Shell. Przesuwalna lupa podąża za kursorem i pokazuje powiększony obszar wokół niego, płynnie i na dowolnym monitorze.

## Funkcje

- **Lupa podążająca za kursorem**, z regulowaną płynnością śledzenia.
- **Obsługa wielu monitorów.** Lupę można przeciągnąć w dowolne miejsce wspólnego obszaru wszystkich monitorów.
- **Poziomy powiększenia** od 1,5× do 6×, zmieniane w trakcie pracy.
- **Rozmiary lupy:** mała (320 × 240), średnia (480 × 360), duża (640 × 480) i bardzo duża (800 × 600).
- **Ramka lupy:** brak, delikatna lub wyraźna.
- **Zawsze na wierzchu.** Po wyłączeniu lupa chowa się, gdy zasłania ją aktywne okno, i wraca, gdy okno się oddali.
- **Położenie początkowe:** róg ekranu albo środek.
- **Menu pod prawym przyciskiem myszy** z wszystkimi powyższymi ustawieniami.
- Działa także nad oknami pełnoekranowymi, np. przeglądarką na pełnym ekranie.

## Domyślne skróty

| Skrót       | Działanie                                          |
| ----------- | -------------------------------------------------- |
| `<Super>+Z` | Włącza i wyłącza lupę.                             |
| `<Super>+X` | Wstrzymuje lub wznawia śledzenie kursora.          |

## Menu pod prawym przyciskiem myszy

| Pozycja               | Opcje                                                 |
| --------------------- | ----------------------------------------------------- |
| Zoom                  | 1,5×, 2×, 2,5×, 3×, 4×, 5×, 6×                        |
| Rozmiar               | Mała, średnia, duża, bardzo duża                      |
| Śledzenie kursora     | Włączone lub wyłączone                                |
| Płynność śledzenia    | Bardzo płynna, płynna, szybka                         |
| Ramka lupy            | Brak, delikatna, wyraźna                              |
| Położenie początkowe  | Lewy górny, prawy górny, lewy dolny, prawy dolny, środek |
| Zawsze na wierzchu    | Włączone lub wyłączone                                |

## Ustawienia

Poziom powiększenia, rozmiar lupy, płynność śledzenia, położenie początkowe, styl ramki i „Zawsze na wierzchu” wybrane w menu pod prawym przyciskiem myszy są zapamiętywane między sesjami.

Okno ustawień (aplikacja Rozszerzenia) pozwala dodatkowo zmienić domyślny poziom powiększenia, czas animacji, płynność kursora, automatyczny start śledzenia przy włączeniu lupy oraz oba skróty klawiszowe. Jest obecnie tylko po angielsku.

## Instalacja

Pobierz najnowszy plik `.zip` ze strony [Wydań](https://github.com/1Pelko/smoothzoom/releases) i zainstaluj go:

```bash
gnome-extensions install --force smoothzoom@1pelko.github.io.zip
gnome-extensions enable smoothzoom@1pelko.github.io
```

Albo zbuduj i zainstaluj ze źródeł:

```bash
make pack
gnome-extensions install --force smoothzoom@1pelko.github.io.zip
gnome-extensions enable smoothzoom@1pelko.github.io
```

W Waylandzie po instalacji lub aktualizacji trzeba się wylogować i zalogować ponownie, żeby GNOME Shell wczytał nowy kod.

## Launcher (opcjonalnie)

Żeby dodać pozycję „Smooth Zoom” z ikoną do menu aplikacji, dzięki której lupę można włączać kliknięciem lub przypiąć do zasobnika, uruchom w folderze projektu:

```bash
./launcher/install-launcher.sh
```

Launcher działa tylko wtedy, gdy rozszerzenie jest włączone. Jeśli ikona nie zmieni się od razu, wyloguj się i zaloguj ponownie.

## Zgodność

Rozwijane i testowane na GNOME Shell 50 (Ubuntu 26.04 LTS). Metadane wymieniają GNOME Shell od 45 do 50, ale wersje inne niż 50 nie były testowane.

## Znane ograniczenia

- Menu kontekstowe jest tylko po polsku.

## Pomoc AI

Duża część zmian wprowadzonych w oryginalnym projekcie (menu lupy, poprawka pełnego ekranu, zachowanie „Zawsze na wierzchu”, zapamiętywanie ustawień) powstała z pomocą Claude, asystenta AI firmy Anthropic, i została przetestowana ręcznie przez autora. Kod nie przeszedł recenzji zespołu GNOME Extensions i nie jest opublikowany na extensions.gnome.org. Dystrybucja odbywa się wyłącznie przez GitHub.

## Autorzy i licencja

Projekt powstał na bazie [Smooth Zoom](https://github.com/kevinchappell/smoothzoom) autorstwa Kevina Chappella i został istotnie zmieniony. Udostępniany na licencji MIT, zobacz [LICENSE](LICENSE).
