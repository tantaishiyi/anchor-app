use super::*;

#[test]
fn http_errors_are_serializable_and_terminal_codes_ignore_details() {
    for status in [401, 402, 429, 500] {
        let error = decode_deepseek(status, b"provider detail", "fake-key-1234").unwrap_err();
        assert_eq!(error.code, format!("http{status}"));
        assert_eq!(error.stops_retry(), matches!(status, 401 | 402));
        assert_eq!(serde_json::to_value(&error).unwrap(), serde_json::json!({
            "code": format!("http{status}"), "message": "[key..1234]:provider detail"
        }));
    }
    // 错误体丢失不影响认证/余额错误分类。
    assert!(decode_deepseek(401, b"", "fake").unwrap_err().stops_retry());
}

#[test]
fn deepseek_success_and_invalid_responses_are_distinct() {
    assert_eq!(decode_deepseek(200, br#"{"choices":[{"message":{"content":"  hello  "}}]}"#, "fake").unwrap(), "hello");
    assert_eq!(decode_deepseek(200, b"not json", "fake").unwrap_err().code, "bad-json");
    for body in ["{}", r#"{"choices":[]}"#, r#"{"choices":[{"message":{"content":" "}}]}"#] {
        assert_eq!(decode_deepseek(200, body.as_bytes(), "fake").unwrap_err().code, "empty-content");
    }
}

#[test]
fn concurrent_results_do_not_share_errors() {
    let a = std::thread::spawn(|| decode_deepseek(401, b"A", "fake-a").unwrap_err());
    let b = std::thread::spawn(|| decode_deepseek(429, b"B", "fake-b").unwrap_err());
    let a = a.join().unwrap();
    let b = b.join().unwrap();
    assert_eq!(a.code, "http401");
    assert!(a.message.ends_with(":A"));
    assert_eq!(b.code, "http429");
    assert!(b.message.ends_with(":B"));
    assert!(ai_last_error().is_empty());
}

#[test]
fn claude_checks_api_error_even_with_success_subtype_or_failed_exit() {
    for success in [true, false] {
        for status in [serde_json::json!(401), serde_json::json!("402")] {
            let stdout = serde_json::to_vec(&serde_json::json!({
                "subtype": "success", "api_error_status": status, "result": "not a reply"
            })).unwrap();
            assert!(decode_claude(&stdout, success, 1, b"stderr").unwrap_err().stops_retry());
        }
    }
    assert_eq!(decode_claude(br#"{"is_error":true}"#, true, 0, b"").unwrap_err().code, "claude:api-error");
    assert_eq!(decode_claude(b"bad json", false, 7, b"not logged in").unwrap_err().code, "claude:exit7");
    assert_eq!(decode_claude(b"bad json", true, 0, b"").unwrap_err().code, "claude:bad-json");
    assert_eq!(decode_claude(br#"{"result":" "}"#, true, 0, b"").unwrap_err().code, "claude:empty-result");
    assert_eq!(decode_claude(br#"{"result":" hello ","api_error_status":null}"#, true, 0, b"").unwrap(), "hello");
}

#[test]
fn reasoning_fallback_keeps_budget_json_and_temperature_rules() {
    let reasoning = build_body("test", &[], 9000, 0.3, true, Some("high"));
    assert_eq!(reasoning["max_tokens"], 8000);
    assert!(reasoning.get("temperature").is_none());
    assert_eq!(reasoning["thinking"]["type"], "enabled");
    assert_eq!(reasoning["response_format"]["type"], "json_object");
    let fallback = build_body("test", &[], 9000, 0.3, true, None);
    assert_eq!(fallback["max_tokens"], 8000);
    assert!(fallback.get("temperature").is_some());
    assert!(fallback.get("thinking").is_none());
}

#[test]
fn key_write_failure_is_returned_without_touching_real_config() {
    // NUL 路径在 Windows/Unix 都无效，不接触任何真实配置文件。
    let error = write_key(std::path::Path::new("\0"), "fake-key").unwrap_err();
    assert_eq!(error.code, "key-write");
    assert!(!error.message.is_empty());
}
