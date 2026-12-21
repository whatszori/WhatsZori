// Package locale translates the few things Go itself shows: the tray menu and the generic parts
// of notifications. The window has its own, bigger dictionaries (frontend/src/i18n). The language
// is the one chosen in Settings → Appearance ("auto": the system's).
package locale

import (
	"os"
	"strings"
	"sync"
)

var (
	mu   sync.RWMutex
	pick func() string
)

// Use sets where the chosen language comes from (a code, "auto" or "").
func Use(fn func() string) {
	mu.Lock()
	pick = fn
	mu.Unlock()
}

func lang() string {
	mu.RLock()
	fn := pick
	mu.RUnlock()
	code := ""
	if fn != nil {
		code = fn()
	}
	if code == "" || code == "auto" {
		code = system()
	}
	return strings.ToLower(strings.SplitN(strings.SplitN(code, "-", 2)[0], "_", 2)[0])
}

// system is the OS language: LANG and friends, or Windows' own (see locale_windows.go).
func system() string {
	if s := osLanguage(); s != "" {
		return s
	}
	for _, k := range []string{"LC_ALL", "LC_MESSAGES", "LANG"} {
		if v := os.Getenv(k); v != "" && v != "C" && v != "POSIX" {
			return v
		}
	}
	return "en"
}

// T is s in the chosen language, or s itself.
func T(s string) string {
	if d, ok := dicts[lang()]; ok {
		if v, ok := d[s]; ok {
			return v
		}
	}
	return s
}

var dicts = map[string]map[string]string{
	"ru": {
		"Open WhatsZori": "Открыть WhatsZori", "Quit WhatsZori": "Выйти из WhatsZori",
		"New message": "Новое сообщение", "%d new messages": "Новых сообщений: %d", "%s (%d new)": "%s (новых: %d)",
		"Reply": "Ответить", "Mark as read": "Прочитано",
		"WhatsZori is still running in the tray and keeps receiving messages. Quit it from the tray icon.": "WhatsZori продолжает работать в трее и получать сообщения. Выйти можно через значок в трее.",
		"Incoming voice call":  "Входящий голосовой звонок",
		"Incoming video call":  "Входящий видеозвонок",
		"Missed voice call":    "Пропущенный голосовой звонок",
		"Missed video call":    "Пропущенный видеозвонок",
		"answer on your phone": "ответьте на телефоне",
		"Decline":              "Отклонить",
	},
	"uk": {
		"Open WhatsZori": "Відкрити WhatsZori", "Quit WhatsZori": "Вийти з WhatsZori",
		"New message": "Нове повідомлення", "%d new messages": "Нових повідомлень: %d", "%s (%d new)": "%s (нових: %d)",
		"Reply": "Відповісти", "Mark as read": "Прочитано",
		"WhatsZori is still running in the tray and keeps receiving messages. Quit it from the tray icon.": "WhatsZori і далі працює в треї та отримує повідомлення. Вийти можна через значок у треї.",
		"Incoming voice call":  "Вхідний голосовий дзвінок",
		"Incoming video call":  "Вхідний відеодзвінок",
		"Missed voice call":    "Пропущений голосовий дзвінок",
		"Missed video call":    "Пропущений відеодзвінок",
		"answer on your phone": "відповідайте на телефоні",
		"Decline":              "Відхилити",
	},
	"kk": {
		"Open WhatsZori": "WhatsZori ашу", "Quit WhatsZori": "WhatsZori-ден шығу",
		"New message": "Жаңа хабар", "%d new messages": "Жаңа хабарлар: %d", "%s (%d new)": "%s (жаңа: %d)",
		"Reply": "Жауап беру", "Mark as read": "Оқылды",
		"WhatsZori is still running in the tray and keeps receiving messages. Quit it from the tray icon.": "WhatsZori жүйелік тақтада жұмысын жалғастырып, хабарлар қабылдайды. Шығу үшін тақтадағы белгішені пайдаланыңыз.",
		"Incoming voice call":  "Кіріс дауыстық қоңырау",
		"Incoming video call":  "Кіріс бейнеқоңырау",
		"Missed voice call":    "Қабылданбаған дауыстық қоңырау",
		"Missed video call":    "Қабылданбаған бейнеқоңырау",
		"answer on your phone": "телефоннан жауап беріңіз",
		"Decline":              "Қабылдамау",
	},
	"uz": {
		"Open WhatsZori": "WhatsZori’ni ochish", "Quit WhatsZori": "WhatsZori’dan chiqish",
		"New message": "Yangi xabar", "%d new messages": "Yangi xabarlar: %d", "%s (%d new)": "%s (yangi: %d)",
		"Reply": "Javob berish", "Mark as read": "Oʻqildi",
		"WhatsZori is still running in the tray and keeps receiving messages. Quit it from the tray icon.": "WhatsZori tizim panelida ishlashda va xabarlarni qabul qilishda davom etadi. Chiqish uchun paneldagi belgidan foydalaning.",
		"Incoming voice call":  "Kiruvchi ovozli qoʻngʻiroq",
		"Incoming video call":  "Kiruvchi video qoʻngʻiroq",
		"Missed voice call":    "Javobsiz ovozli qoʻngʻiroq",
		"Missed video call":    "Javobsiz video qoʻngʻiroq",
		"answer on your phone": "telefonda javob bering",
		"Decline":              "Rad etish",
	},
	"tr": {
		"Open WhatsZori": "WhatsZori’yi aç", "Quit WhatsZori": "WhatsZori’den çık",
		"New message": "Yeni mesaj", "%d new messages": "%d yeni mesaj", "%s (%d new)": "%s (%d yeni)",
		"Reply": "Yanıtla", "Mark as read": "Okundu",
		"WhatsZori is still running in the tray and keeps receiving messages. Quit it from the tray icon.": "WhatsZori sistem tepsisinde çalışmaya ve mesaj almaya devam ediyor. Tepsi simgesinden çıkabilirsiniz.",
		"Incoming voice call":  "Gelen sesli arama",
		"Incoming video call":  "Gelen görüntülü arama",
		"Missed voice call":    "Cevapsız sesli arama",
		"Missed video call":    "Cevapsız görüntülü arama",
		"answer on your phone": "telefonunuzdan yanıtlayın",
		"Decline":              "Reddet",
	},
	"de": {
		"Open WhatsZori": "WhatsZori öffnen", "Quit WhatsZori": "WhatsZori beenden",
		"New message": "Neue Nachricht", "%d new messages": "%d neue Nachrichten", "%s (%d new)": "%s (%d neu)",
		"Reply": "Antworten", "Mark as read": "Als gelesen markieren",
		"WhatsZori is still running in the tray and keeps receiving messages. Quit it from the tray icon.": "WhatsZori läuft im Infobereich weiter und empfängt Nachrichten. Beenden kannst du es über das Symbol dort.",
		"Incoming voice call":  "Eingehender Sprachanruf",
		"Incoming video call":  "Eingehender Videoanruf",
		"Missed voice call":    "Verpasster Sprachanruf",
		"Missed video call":    "Verpasster Videoanruf",
		"answer on your phone": "am Handy annehmen",
		"Decline":              "Ablehnen",
	},
	"es": {
		"Open WhatsZori": "Abrir WhatsZori", "Quit WhatsZori": "Salir de WhatsZori",
		"New message": "Mensaje nuevo", "%d new messages": "%d mensajes nuevos", "%s (%d new)": "%s (%d nuevos)",
		"Reply": "Responder", "Mark as read": "Marcar como leído",
		"WhatsZori is still running in the tray and keeps receiving messages. Quit it from the tray icon.": "WhatsZori sigue en la bandeja del sistema y recibe mensajes. Puedes salir desde su icono.",
		"Incoming voice call":  "Llamada de voz entrante",
		"Incoming video call":  "Videollamada entrante",
		"Missed voice call":    "Llamada de voz perdida",
		"Missed video call":    "Videollamada perdida",
		"answer on your phone": "contesta en el teléfono",
		"Decline":              "Rechazar",
	},
	"it": {
		"Open WhatsZori": "Apri WhatsZori", "Quit WhatsZori": "Esci da WhatsZori",
		"New message": "Nuovo messaggio", "%d new messages": "%d nuovi messaggi", "%s (%d new)": "%s (%d nuovi)",
		"Reply": "Rispondi", "Mark as read": "Segna come letto",
		"WhatsZori is still running in the tray and keeps receiving messages. Quit it from the tray icon.": "WhatsZori resta attivo nell’area di notifica e continua a ricevere messaggi. Puoi uscire dalla sua icona.",
		"Incoming voice call":  "Chiamata vocale in arrivo",
		"Incoming video call":  "Videochiamata in arrivo",
		"Missed voice call":    "Chiamata vocale persa",
		"Missed video call":    "Videochiamata persa",
		"answer on your phone": "rispondi sul telefono",
		"Decline":              "Rifiuta",
	},
}
