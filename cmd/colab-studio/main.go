package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	"github.com/echohuhu/colab-studio/internal/server"
)

const Version = "0.1.0"

func defaultPort() int {
	if p := os.Getenv("PORT"); p != "" {
		if n, err := strconv.Atoi(p); err == nil && n > 0 {
			return n
		}
	}
	return 4780
}

func main() {
	var port int
	var listenHost string
	var showVersion bool

	flag.IntVar(&port, "port", defaultPort(), "HTTP port to listen on")
	flag.IntVar(&port, "p", defaultPort(), "HTTP port to listen on (shorthand)")
	flag.StringVar(&listenHost, "host", "127.0.0.1", "Host interface to bind")
	flag.BoolVar(&showVersion, "version", false, "Print version and exit")
	flag.Parse()

	if showVersion {
		fmt.Printf("colab-studio %s (Go)\n", Version)
		return
	}

	addr := net.JoinHostPort(listenHost, strconv.Itoa(port))
	ln, err := net.Listen("tcp", addr)
	if err != nil {
		log.Fatalf("[colab-studio] failed to bind %s: %v", addr, err)
	}

	app := server.New(server.Options{
		Port:     port,
		AutoSync: true,
	})

	httpSrv := &http.Server{
		Handler: app.Handler,
	}

	fmt.Printf("[colab-studio] listening at http://%s (mode=real, mcp=http://%s/mcp)\n", addr, addr)

	sigCh := make(chan os.Signal, 2)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)

	go func() {
		<-sigCh
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = httpSrv.Shutdown(ctx)
		app.Dispose()
	}()

	if err := httpSrv.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
		app.Dispose()
		log.Fatalf("[colab-studio] server error: %v", err)
	}
}
