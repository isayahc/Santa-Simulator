//! Consumer-side production extension. The host passes one immutable snapshot per
//! request. Only the validated definition is retained between calls.
mod production;
use production::{Plan, Request};
use serde_json::{json, Value};
use std::cell::RefCell;

thread_local! { static PLAN: RefCell<Option<Plan>> = const { RefCell::new(None) }; }

pub fn dispatch(op: u32, input: &str) -> Result<Value, String> {
    match op {
        0 => {
            let plan: Plan = serde_json::from_str(input).map_err(|e| e.to_string())?;
            plan.validate()?;
            let state = plan.initial();
            PLAN.with(|p| p.replace(Some(plan)));
            Ok(json!(state))
        }
        1 => {
            let cmd: Request = serde_json::from_str(input).map_err(|e| e.to_string())?;
            PLAN.with(|p| {
                p.borrow()
                    .as_ref()
                    .ok_or("Missing definition")?
                    .execute(cmd)
            })
        }
        2 | 3 => {
            // Keep the OI archive and mesh buffers on the display side. Only
            // validated native placements and asset identities cross back.
            let scene = if op == 2 {
                let (id, document) = input.split_once('\n').ok_or("Missing scene ID")?;
                forma_core::oi::import(document, id)
            } else {
                forma_core::Scene::from_json(input)
            }
            .map_err(|e| e.to_string())?;
            Ok(json!({"id":scene.id,"revision":scene.revision,"instances":scene.instances}))
        }
        _ => Err("Unknown operation".into()),
    }
}

#[cfg(target_arch = "wasm32")]
mod abi {
    use super::*;
    /// Allocate a guest-owned buffer. The caller pairs every buffer with free.
    #[no_mangle]
    pub extern "C" fn alloc(n: usize) -> *mut u8 {
        Box::into_raw(vec![0u8; n].into_boxed_slice()) as *mut u8
    }
    /// # Safety
    /// ptr and n must describe a live allocation from alloc or run, exactly once.
    #[no_mangle]
    pub unsafe extern "C" fn free(ptr: *mut u8, n: usize) {
        drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, n)))
    }
    /// # Safety
    /// Input is the initialized buffer from alloc. High 32 bits return length.
    #[no_mangle]
    pub unsafe extern "C" fn run(op: u32, ptr: *const u8, n: usize) -> u64 {
        let result = std::str::from_utf8(std::slice::from_raw_parts(ptr, n))
            .map_err(|e| e.to_string())
            .and_then(|s| dispatch(op, s));
        let bytes = serde_json::to_vec(&result).unwrap().into_boxed_slice();
        ((bytes.len() as u64) << 32) | Box::into_raw(bytes) as *mut u8 as u64
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn native_plan_matches_browser_fixture() {
        let mut state = dispatch(0, include_str!("../../scenarios/furniture.json")).unwrap();
        for _ in 0..12 {
            let next = dispatch(1, &json!({"kind":"shift","state":state}).to_string()).unwrap();
            state = next["state"].clone();
        }
        assert_eq!(state["stages"], json!({"A":"ready","B":"ready"}));
        let loaded = dispatch(1, &json!({"kind":"load","state":state}).to_string()).unwrap();
        assert_eq!(loaded["stock"], json!({"oak":0,"wax":0,"dowel":0}));
        assert_eq!(loaded["batch"], json!(["A"]));
    }

    #[test]
    fn autonomous_transfers_reserve_the_only_cargo_slot() {
        let mut plan: Value =
            serde_json::from_str(include_str!("../../scenarios/furniture.json")).unwrap();
        plan["transport"] = json!({"dispatch": 2, "loading": 7});
        let mut state = dispatch(0, &plan.to_string()).unwrap();
        let mut saw_overlap = false;
        let mut saw_reservation = false;
        for _ in 0..25 {
            let next = dispatch(1, &json!({"kind":"tick","state":state}).to_string()).unwrap();
            state = next["state"].clone();
            let jobs = state["jobs"].as_object().unwrap();
            let loads = jobs
                .values()
                .filter(|job| job["transfer"] == "loading")
                .count();
            let aboard = state["stages"]
                .as_object()
                .unwrap()
                .values()
                .filter(|v| **v == "truck")
                .count();
            assert!(loads + aboard <= 1);
            if loads == 1 {
                saw_reservation = true;
                assert!(dispatch(1, &json!({"kind":"load","state":state}).to_string()).is_err());
                saw_overlap |= jobs.values().any(|job| job["transfer"] == "dispatch");
            }
        }
        assert!(saw_reservation && saw_overlap);
        assert_eq!(state["stages"], json!({"A":"truck","B":"ready"}));
    }
}
