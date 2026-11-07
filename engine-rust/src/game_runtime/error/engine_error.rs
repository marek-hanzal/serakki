use serde::Serialize;

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum ErrorCode {
    InvalidMessage,
    InvalidRuntime,
    CheatsDisabled,
    UnsupportedOperation,
    AdmissionRejected,
    OwnerUnavailable,
    ControlUnavailable,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct EngineError {
    pub code: ErrorCode,
    pub message: String,
    #[serde(rename = "domainTag", skip_serializing_if = "Option::is_none")]
    pub domain_tag: Option<String>,
}

impl EngineError {
    pub fn new(code: ErrorCode, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
            domain_tag: None,
        }
    }

    pub fn domain(tag: &str, message: impl Into<String>) -> Self {
        Self {
            code: match tag {
                "ItemNotFoundError" => ErrorCode::OwnerUnavailable,
                "ProductionLineNotFoundError" => ErrorCode::ControlUnavailable,
                "CounterEvaluationError" | "InputRunPlanInvalidError" => ErrorCode::InvalidRuntime,
                _ => ErrorCode::AdmissionRejected,
            },
            message: message.into(),
            domain_tag: Some(tag.to_owned()),
        }
    }
}

impl std::fmt::Display for EngineError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str(&self.message)
    }
}

impl std::error::Error for EngineError {}
