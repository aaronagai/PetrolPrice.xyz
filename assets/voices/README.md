# Voice avatars

Drop profile photos here for the landing Voices marquee (`section.lt-voices`).

## Naming

Lowercase first + last name, no spaces or punctuation, `.jpg`:

| Card            | Filename            |
|-----------------|---------------------|
| Maya Chen       | `mayachen.jpg`      |
| Jordan Lee      | `jordanlee.jpg`     |
| Priya Nair      | `priyanair.jpg`     |
| Omar Haddad     | `omarhaddad.jpg`    |
| Sofia Reyes     | `sofiareyes.jpg`    |
| Kenji Watanabe  | `kenjiwatanabe.jpg` |

## Markup

Cards use empty gray circles until photos exist. After dropping a file, switch that card’s avatar to:

```html
<img class="lt-voice-av" src="/assets/voices/mayachen.jpg" alt="">
```

CSS already circular-crops `img.lt-voice-av` / `.lt-voice-av` (52×52, `object-fit: cover`).
