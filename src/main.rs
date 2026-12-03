use axum::{
    Json, Router,
    response::Html,
    routing::{get, post},
};
use serde::{Deserialize, Serialize};
use tower_http::limit::RequestBodyLimitLayer;

const INDEX: &str = include_str!("../static/index.html");

#[derive(Deserialize)]
struct CmdRequest {
    input: String,
}

#[derive(Serialize)]
struct CmdResponse {
    output: String,
    clear: bool,
}

/// Edit this function to add your own commands.
fn run(input: &str) -> CmdResponse {
    let mut parts = input.split_whitespace();
    let cmd = parts.next().unwrap_or("").to_lowercase();
    let args: Vec<&str> = parts.collect();

    let out = |s: &str| CmdResponse {
        output: s.to_string(),
        clear: false,
    };

    match cmd.as_str() {
        "" => out(""),
        "help" => out(
            "Available commands:\n\
             \x20 help       show this message\n\
             \x20 about      who I am\n\
             \x20 projects   things I've built\n\
             \x20 contact    how to reach me\n\
             \x20 echo TEXT  repeat text\n\
             \x20 date       server time (UTC)\n\
             \x20 whoami     you, apparently\n\
             \x20 clear      clear the screen",
        ),
        "about" => out("Hi! Edit src/main.rs to put your bio here."),
        "projects" => out(
            "1. webterm   - this very website, written in Rust\n\
             2. (add yours in src/main.rs)",
        ),
        "contact" => out("email: you@example.com\ngithub: github.com/yourname"),
        "echo" => out(&args.join(" ")),
        "date" => {
            let secs = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_secs())
                .unwrap_or(0);
            out(&format!("{secs} seconds since the Unix epoch (UTC)"))
        }
        "whoami" => out("guest"),
        "clear" => CmdResponse {
            output: String::new(),
            clear: true,
        },
        other => out(&format!("{other}: command not found. Try 'help'.")),
    }
}

async fn command(Json(req): Json<CmdRequest>) -> Json<CmdResponse> {
    // Input is only ever matched against the command table above, never executed.
    let input: String = req.input.chars().take(200).collect();
    Json(run(&input))
}

#[tokio::main]
async fn main() {
    let app = Router::new()
        .route("/", get(|| async { Html(INDEX) }))
        .route("/api/cmd", post(command))
        .layer(RequestBodyLimitLayer::new(4096));

    let addr = std::env::var("BIND").unwrap_or_else(|_| "127.0.0.1:3000".into());
    let listener = tokio::net::TcpListener::bind(&addr).await.expect("bind failed");
    println!("webterm listening on http://{addr}");
    axum::serve(listener, app).await.unwrap();
}
