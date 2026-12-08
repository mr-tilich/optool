#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::net::TcpStream;
use std::path::PathBuf;
use std::process::{Child, Command};
use std::sync::Mutex;
use std::thread;
use std::time::Duration;
use tauri::{Manager, RunEvent};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

struct BackendProcess(Mutex<Option<Child>>);

fn is_backend_running() -> bool {
    TcpStream::connect_timeout(
        &"127.0.0.1:8765".parse().unwrap(),
        Duration::from_millis(150),
    )
    .is_ok()
}

fn find_bundled_backend() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let dir = exe.parent()?;

    // Installed NSIS app places externalBin right beside asus-op-system.exe
    let direct = dir.join("asus-op-backend.exe");
    if direct.exists() {
        return Some(direct);
    }

    // Also check target-triple suffix (used in dev target folder)
    let triple = dir.join("asus-op-backend-x86_64-pc-windows-msvc.exe");
    if triple.exists() {
        return Some(triple);
    }

    None
}

fn find_project_root() -> Option<PathBuf> {
    if let Ok(cwd) = std::env::current_dir() {
        if cwd.join("backend").join("run.py").exists() {
            return Some(cwd);
        }
        if let Some(parent) = cwd.parent() {
            if parent.join("backend").join("run.py").exists() {
                return Some(parent.to_path_buf());
            }
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        for ancestor in exe.ancestors().skip(1) {
            if ancestor.join("backend").join("run.py").exists() {
                return Some(ancestor.to_path_buf());
            }
        }
    }
    None
}

fn spawn_backend() -> Option<Child> {
    if is_backend_running() {
        return None;
    }

    let mut cmd = if let Some(sidecar) = find_bundled_backend() {
        let mut c = Command::new(&sidecar);
        if let Some(parent) = sidecar.parent() {
            c.current_dir(parent);
        }
        c
    } else {
        let root = find_project_root()?;
        let run_py = root.join("backend").join("run.py");
        let venv_python = root
            .join("backend")
            .join(".venv")
            .join("Scripts")
            .join("python.exe");
        let python_exe = if venv_python.exists() {
            venv_python
        } else {
            PathBuf::from("python")
        };
        let mut c = Command::new(python_exe);
        c.arg(&run_py).current_dir(&root);
        c
    };

    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let child = cmd.spawn().ok()?;

    // Wait briefly until FastAPI is listening so the UI opens with data immediately
    for _ in 0..40 {
        if is_backend_running() {
            break;
        }
        thread::sleep(Duration::from_millis(150));
    }

    Some(child)
}

#[tauri::command]
fn exit_app(app: tauri::AppHandle) {
    if let Some(state) = app.try_state::<BackendProcess>() {
        if let Ok(mut guard) = state.0.lock() {
            if let Some(mut child) = guard.take() {
                let _ = child.kill();
            }
        }
    }
    app.exit(0);
}

fn main() {
    let app = tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![exit_app])
        .setup(|app| {
            let child = spawn_backend();
            app.manage(BackendProcess(Mutex::new(child)));
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building ASUS OP System");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            if let Some(state) = app_handle.try_state::<BackendProcess>() {
                if let Ok(mut guard) = state.0.lock() {
                    if let Some(mut child) = guard.take() {
                        let _ = child.kill();
                    }
                }
            }
        }
    });
}
