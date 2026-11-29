package backup

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/binary"
	"errors"
	"fmt"
	"io"

	"golang.org/x/crypto/argon2"
)

// A backup is a tar stream encrypted with a key from the password (Argon2id), in 1 MiB chunks
// sealed with AES-GCM. Each chunk's nonce is its number and the last one is marked, so chunks
// can't be reordered, dropped or cut off without the file failing to open.

const (
	magic     = "WZBACKUP1\n"
	chunkSize = 1 << 20
	saltLen   = 16
)

var ErrWrongPassword = errors.New("wrong password, or not a WhatsZori backup")

type params struct {
	Time, Memory uint32
	Threads      uint8
}

var defaultParams = params{Time: 3, Memory: 64 * 1024, Threads: 4}

func key(pw string, salt []byte, p params) []byte {
	return argon2.IDKey([]byte(pw), salt, p.Time, p.Memory, p.Threads, 32)
}

func newGCM(k []byte) (cipher.AEAD, error) {
	b, err := aes.NewCipher(k)
	if err != nil {
		return nil, err
	}
	return cipher.NewGCM(b)
}

func nonce(n uint64) []byte {
	out := make([]byte, 12)
	binary.BigEndian.PutUint64(out[4:], n)
	return out
}

type writer struct {
	w    io.Writer
	aead cipher.AEAD
	buf  []byte
	n    uint64
}

// encrypt returns a writer that encrypts into w; Close writes the last chunk.
func encrypt(w io.Writer, pw string) (io.WriteCloser, error) {
	salt := make([]byte, saltLen)
	if _, err := rand.Read(salt); err != nil {
		return nil, err
	}
	p := defaultParams
	aead, err := newGCM(key(pw, salt, p))
	if err != nil {
		return nil, err
	}
	head := append([]byte(magic), salt...)
	head = binary.BigEndian.AppendUint32(head, p.Time)
	head = binary.BigEndian.AppendUint32(head, p.Memory)
	head = append(head, p.Threads)
	if _, err := w.Write(head); err != nil {
		return nil, err
	}
	return &writer{w: w, aead: aead, buf: make([]byte, 0, chunkSize)}, nil
}

func (e *writer) Write(p []byte) (int, error) {
	total := len(p)
	for len(p) > 0 {
		n := min(chunkSize-len(e.buf), len(p))
		e.buf = append(e.buf, p[:n]...)
		p = p[n:]
		if len(e.buf) == chunkSize {
			if err := e.flush(false); err != nil {
				return 0, err
			}
		}
	}
	return total, nil
}

func (e *writer) flush(last bool) error {
	flag := []byte{0}
	if last {
		flag[0] = 1
	}
	sealed := e.aead.Seal(nil, nonce(e.n), e.buf, flag)
	e.n++
	e.buf = e.buf[:0]
	var size [4]byte
	binary.BigEndian.PutUint32(size[:], uint32(len(sealed)))
	if _, err := e.w.Write(size[:]); err != nil {
		return err
	}
	_, err := e.w.Write(sealed)
	return err
}

func (e *writer) Close() error { return e.flush(true) }

type reader struct {
	r    io.Reader
	aead cipher.AEAD
	buf  []byte
	n    uint64
	done bool
}

// decrypt returns a reader of the plain stream; a wrong password fails on the first chunk.
func decrypt(r io.Reader, pw string) (io.Reader, error) {
	head := make([]byte, len(magic)+saltLen+9)
	if _, err := io.ReadFull(r, head); err != nil || string(head[:len(magic)]) != magic {
		return nil, errors.New("not a WhatsZori backup")
	}
	salt := head[len(magic) : len(magic)+saltLen]
	rest := head[len(magic)+saltLen:]
	p := params{Time: binary.BigEndian.Uint32(rest), Memory: binary.BigEndian.Uint32(rest[4:]), Threads: rest[8]}
	if p.Time == 0 || p.Time > 20 || p.Memory > 1<<21 || p.Threads == 0 {
		return nil, errors.New("not a WhatsZori backup")
	}
	aead, err := newGCM(key(pw, salt, p))
	if err != nil {
		return nil, err
	}
	d := &reader{r: r, aead: aead}
	// the first chunk tells a wrong password right away
	if err := d.next(); err != nil {
		return nil, err
	}
	return d, nil
}

func (d *reader) next() error {
	var size [4]byte
	if _, err := io.ReadFull(d.r, size[:]); err != nil {
		return fmt.Errorf("the backup is cut short")
	}
	n := binary.BigEndian.Uint32(size[:])
	if n > chunkSize+64 {
		return errors.New("the backup is damaged")
	}
	sealed := make([]byte, n)
	if _, err := io.ReadFull(d.r, sealed); err != nil {
		return fmt.Errorf("the backup is cut short")
	}
	for _, flag := range []byte{0, 1} {
		plain, err := d.aead.Open(nil, nonce(d.n), sealed, []byte{flag})
		if err == nil {
			d.buf, d.done = plain, flag == 1
			d.n++
			return nil
		}
	}
	if d.n == 0 {
		return ErrWrongPassword
	}
	return errors.New("the backup is damaged")
}

func (d *reader) Read(p []byte) (int, error) {
	for len(d.buf) == 0 {
		if d.done {
			return 0, io.EOF
		}
		if err := d.next(); err != nil {
			return 0, err
		}
	}
	n := copy(p, d.buf)
	d.buf = d.buf[n:]
	return n, nil
}
