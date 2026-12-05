use serde::{Serialize, Serializer};

/// Errors returned to the frontend as plain, user-readable strings.
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("{0}")]
    Invalid(String),
    #[error("Not found: {0}")]
    NotFound(String),
    #[error("Database error: {0}")]
    Db(#[from] rusqlite::Error),
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Git: {0}")]
    Git(String),
    #[error("Process: {0}")]
    Process(String),
    #[error("{0}")]
    Other(String),
}

impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

impl From<anyhow_like::Error> for AppError {
    fn from(e: anyhow_like::Error) -> Self {
        AppError::Other(e.0)
    }
}

/// Tiny shim so other modules can bubble up arbitrary string errors.
pub mod anyhow_like {
    #[derive(Debug)]
    pub struct Error(pub String);
}

pub type AppResult<T> = Result<T, AppError>;
