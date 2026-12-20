"""Prepare a replacement review restricted to the unfinished approved plan."""
import argparse
import contextlib
import io
import json
import os
from pathlib import Path
import sys
import tempfile

import cleanup_review as review
import execute_cleanup as execution
import m2d_evidence_migrate as migrate
import runner as runner

PARENT_RUN = '50610523078'
PARENT_ATTEMPT = '1'
PARENT_SHA = '3e061247a27c095e790a5e816c33f819a8cfec0a8dd1497c4d68b3debd603ee7'


def remaining(selected, candidates, done, intents):
    execution.require(done == intents, 'unresolved deletion intent')
    execution.require(len(done) >= 380, 'parent journal incomplete')
    result = []
    for item in selected:
        aid = item['id']
        if aid in candidates and aid not in done:
            execution.require(runner.same_source(item, candidates[aid]['artifact']), 'artifact identity changed')
            result.append(item)
    return result


def main():
    execution.require(os.environ.get('GITHUB_REPOSITORY') == runner.REPO
                      and os.environ.get('GITHUB_REF') == 'refs/heads/main'
                      and os.environ.get('GITHUB_EVENT_NAME') == 'push'
                      and os.environ.get('GITHUB_WORKFLOW_REF', '').endswith(
                          '/.github/workflows/evidence-resume-approved.yml@refs/heads/main'),
                      'wrong execution context')
    migrate.FOLDER = runner.discover_folder(Path(os.environ['RCLONE_CONFIG']))
    drive = migrate.Drive(runner.REMOTE)
    raw = drive.cmd('cat', runner.REMOTE + f'maintenance-v1/cleanup-plans/{PARENT_RUN}-{PARENT_ATTEMPT}-{PARENT_SHA}.json')
    _, candidates = execution.approved_plan(raw, PARENT_SHA)
    with tempfile.TemporaryDirectory() as tmp:
        done, intents = execution.read_journal(Path(tmp), drive, PARENT_SHA, candidates)
    execution.require(done == intents, 'unresolved deletion intent')
    original = review.scoped_inventory

    def restricted(*args, **kwargs):
        return remaining(original(*args, **kwargs), candidates, done, intents)

    review.scoped_inventory = restricted
    os.environ['REVIEW_SCOPE'] = 'consolidated-three'
    original_failure_code = review.public_failure_code

    def safe_failure_code(exc):
        # Exact fixed messages from review guards only. Never expose exception text.
        codes = {'Audit expansion budget': 'guard_audit_expansion_budget', 'Audit member invalid': 'guard_audit_member_invalid', 'Corrupt existing pack': 'guard_corrupt_existing_pack', 'Dedicated Drive folder ID not configured': 'guard_dedicated_drive_folder_id_not_configured', 'Destination exists': 'guard_destination_exists', 'Downloaded original hash mismatch': 'guard_downloaded_original_hash_mismatch', 'Drive budget changed': 'guard_drive_budget_changed', 'Drive budget changed before receipt': 'guard_drive_budget_changed_before_receipt', 'Drive quota': 'guard_drive_quota', 'Duplicate Drive file path': 'guard_duplicate_drive_file_path', 'Duplicate ZIP path': 'guard_duplicate_zip_path', 'Duplicate archive path': 'guard_duplicate_archive_path', 'Duplicate inventory identity': 'guard_duplicate_inventory_identity', 'Duplicate member': 'guard_duplicate_member', 'Empty ZIP': 'guard_empty_zip', 'Existing manifest source identity changed': 'guard_existing_manifest_source_identity_changed', 'Expanded member length mismatch': 'guard_expanded_member_length_mismatch', 'GitHub paginated response is not a list': 'guard_github_paginated_response_is_not_a_list', 'GitHub pagination incomplete': 'guard_github_pagination_incomplete', 'GitHub read transport failed': 'guard_github_read_transport_failed', 'GitHub read transport failure': 'guard_github_read_transport_failure', 'Hash collision': 'guard_hash_collision', 'Hydration exceeds local budget': 'guard_hydration_exceeds_local_budget', 'Incomplete readback': 'guard_incomplete_readback', 'Inconsistent catalog': 'guard_inconsistent_catalog', 'Independent source hash mismatch': 'guard_independent_source_hash_mismatch', 'Insufficient space for remote readback': 'guard_insufficient_space_for_remote_readback', 'Invalid archive path or size': 'guard_invalid_archive_path_or_size', 'Invalid artifact identity': 'guard_invalid_artifact_identity', 'Invalid audit identity': 'guard_invalid_audit_identity', 'Invalid ingest limits': 'guard_invalid_ingest_limits', 'Invalid manifest schema': 'guard_invalid_manifest_schema', 'Invalid member digest': 'guard_invalid_member_digest', 'Invalid member size': 'guard_invalid_member_size', 'Invalid original SHA': 'guard_invalid_original_sha', 'Invalid pack hash': 'guard_invalid_pack_hash', 'Invalid remote size': 'guard_invalid_remote_size', 'Invalid source identity': 'guard_invalid_source_identity', 'Invalid transfer allowlist': 'guard_invalid_transfer_allowlist', 'Live GitHub identity changed': 'guard_live_github_identity_changed', 'Local archive budget would be exceeded': 'guard_local_archive_budget_would_be_exceeded', 'Local manifest path mismatch': 'guard_local_manifest_path_mismatch', 'Local manifest set changed': 'guard_local_manifest_set_changed', 'Member exceeds safety limit': 'guard_member_exceeds_safety_limit', 'Missing or invalid SHA-256': 'guard_missing_or_invalid_sha_256', 'No archive to publish': 'guard_no_archive_to_publish', 'Pack member length mismatch': 'guard_pack_member_length_mismatch', 'Remote archive is empty': 'guard_remote_archive_is_empty', 'Remote manifest identity mismatch': 'guard_remote_manifest_identity_mismatch', 'Remote manifest path mismatch': 'guard_remote_manifest_path_mismatch', 'Remote pack SHA mismatch': 'guard_remote_pack_sha_mismatch', 'Remote pack hash mismatch': 'guard_remote_pack_hash_mismatch', 'Remote provenance mismatch': 'guard_remote_provenance_mismatch', 'Remote size changed': 'guard_remote_size_changed', 'Requested ID absent or invalid in inventory': 'guard_requested_id_absent_or_invalid_in_inventory', 'Restore hash mismatch': 'guard_restore_hash_mismatch', 'Restore names mismatch': 'guard_restore_names_mismatch', 'Restore verification failed': 'guard_restore_verification_failed', 'Specify explicit --family or --id': 'guard_specify_explicit_family_or_id', 'Unapproved repo or artifact ID': 'guard_unapproved_repo_or_artifact_id', 'ZIP exceeds limits': 'guard_zip_exceeds_limits', 'ZIP exceeds source size': 'guard_zip_exceeds_source_size', 'ZIP expansion budget exceeded': 'guard_zip_expansion_budget_exceeded', 'archive exceeds cap': 'guard_archive_exceeds_cap', 'archive pack missing': 'guard_archive_pack_missing', 'artifact identity changed': 'guard_artifact_identity_changed', 'artifact outside browser scope': 'guard_artifact_outside_browser_scope', 'artifact outside consolidated scope': 'guard_artifact_outside_consolidated_scope', 'artifact outside focus scope': 'guard_artifact_outside_focus_scope', 'bad ref SHA': 'guard_bad_ref_sha', 'candidate count mismatch': 'guard_candidate_count_mismatch', 'conflicting receipt proof': 'guard_conflicting_receipt_proof', 'conflicting source identity': 'guard_conflicting_source_identity', 'dedicated Drive remote missing': 'guard_dedicated_drive_remote_missing', 'dedicated pilot folder not uniquely resolved': 'guard_dedicated_pilot_folder_not_uniquely_resolved', 'delete failed or uncertain': 'guard_delete_failed_or_uncertain', 'forbidden API path': 'guard_forbidden_api_path', 'historical receipt missing': 'guard_historical_receipt_missing', 'hydrate requires empty archive': 'guard_hydrate_requires_empty_archive', 'hydrated file set mismatch': 'guard_hydrated_file_set_mismatch', 'hydrated file size mismatch': 'guard_hydrated_file_size_mismatch', 'hydrated manifest path mismatch': 'guard_hydrated_manifest_path_mismatch', 'hydrated pack hash mismatch': 'guard_hydrated_pack_hash_mismatch', 'incomplete inventory': 'guard_incomplete_inventory', 'incomplete refs': 'guard_incomplete_refs', 'incomplete run listing': 'guard_incomplete_run_listing', 'invalid GitHub pagination URL': 'guard_invalid_github_pagination_url', 'invalid active head': 'guard_invalid_active_head', 'invalid approval identity': 'guard_invalid_approval_identity', 'invalid archive manifest path': 'guard_invalid_archive_manifest_path', 'invalid artifact ID': 'guard_invalid_artifact_id', 'invalid candidate': 'guard_invalid_candidate', 'invalid candidate size': 'guard_invalid_candidate_size', 'invalid cleanup part': 'guard_invalid_cleanup_part', 'invalid inventory page': 'guard_invalid_inventory_page', 'invalid inventory page size': 'guard_invalid_inventory_page_size', 'invalid inventory schema': 'guard_invalid_inventory_schema', 'invalid journal': 'guard_invalid_journal', 'invalid journal path': 'guard_invalid_journal_path', 'invalid manifest inventory': 'guard_invalid_manifest_inventory', 'invalid max batches': 'guard_invalid_max_batches', 'invalid or duplicate receipt path': 'guard_invalid_or_duplicate_receipt_path', 'invalid plan': 'guard_invalid_plan', 'invalid rate headers': 'guard_invalid_rate_headers', 'invalid receipt identity': 'guard_invalid_receipt_identity', 'invalid receipt inventory': 'guard_invalid_receipt_inventory', 'invalid review scope': 'guard_invalid_review_scope', 'invalid root folder ID': 'guard_invalid_root_folder_id', 'invalid run identity': 'guard_invalid_run_identity', 'invalid signed URL': 'guard_invalid_signed_url', 'invalid signed URL redirect': 'guard_invalid_signed_url_redirect', 'invalid three-part plan': 'guard_invalid_three_part_plan', 'inventory HTTP error': 'guard_inventory_http_error', 'inventory changed while preparing plan': 'guard_inventory_changed_while_preparing_plan', 'inventory page limit': 'guard_inventory_page_limit', 'journal mismatch': 'guard_journal_mismatch', 'journal readback failed': 'guard_journal_readback_failed', 'live source conflicts with existing archive': 'guard_live_source_conflicts_with_existing_archive', 'main changed': 'guard_main_changed', 'main changed during review': 'guard_main_changed_during_review', 'manifest changed': 'guard_manifest_changed', 'manifest path mismatch': 'guard_manifest_path_mismatch', 'manifest size mismatch': 'guard_manifest_size_mismatch', 'missing GitHub read credentials': 'guard_missing_github_read_credentials', 'missing intent': 'guard_missing_intent', 'missing publication receipt': 'guard_missing_publication_receipt', 'missing signed URL': 'guard_missing_signed_url', 'missing token': 'guard_missing_token', 'no generated review artifacts found': 'guard_no_generated_review_artifacts_found', 'original ZIP identity mismatch': 'guard_original_zip_identity_mismatch', 'original digest mismatch': 'guard_original_digest_mismatch', 'other active workflow': 'guard_other_active_workflow', 'plan digest mismatch': 'guard_plan_digest_mismatch', 'plan quota': 'guard_plan_quota', 'plan readback mismatch': 'guard_plan_readback_mismatch', 'protected or mixed members': 'guard_protected_or_mixed_members', 'publication incomplete': 'guard_publication_incomplete', 'publication not verified': 'guard_publication_not_verified', 'receipt changed': 'guard_receipt_changed', 'receipt manifest mismatch': 'guard_receipt_manifest_mismatch', 'receipt or artifact outside visual scope': 'guard_receipt_or_artifact_outside_visual_scope', 'receipt outside product': 'guard_receipt_outside_product', 'receipt remote readback mismatch': 'guard_receipt_remote_readback_mismatch', 'receipt would exceed quota': 'guard_receipt_would_exceed_quota', 'references changed before execution': 'guard_references_changed_before_execution', 'refs changed during scan': 'guard_refs_changed_during_scan', 'remote archive changed during hydration': 'guard_remote_archive_changed_during_hydration', 'signed ZIP read failed': 'guard_signed_zip_read_failed', 'stable inventory subset not established': 'guard_stable_inventory_subset_not_established', 'stale incident changed': 'guard_stale_incident_changed', 'stalled run now has output': 'guard_stalled_run_now_has_output', 'state changed while preparing plan': 'guard_state_changed_while_preparing_plan', 'timestamp lacks timezone': 'guard_timestamp_lacks_timezone', 'unexpected API endpoint': 'guard_unexpected_api_endpoint', 'unexpected ZIP HTTP status': 'guard_unexpected_zip_http_status', 'unexpected git grep output': 'guard_unexpected_git_grep_output', 'unexpected repository': 'guard_unexpected_repository', 'unexpected restore contract': 'guard_unexpected_restore_contract', 'unresolved deletion intent': 'guard_unresolved_deletion_intent', 'unsafe ZIP member': 'guard_unsafe_zip_member', 'unstable artifact inventory': 'guard_unstable_artifact_inventory', 'unsupported batch number': 'guard_unsupported_batch_number', 'unsupported identity': 'guard_unsupported_identity', 'unsupported live identity': 'guard_unsupported_live_identity', 'unsupported remote archive inventory': 'guard_unsupported_remote_archive_inventory', 'wrong execution context': 'guard_wrong_execution_context', 'wrong execution ref': 'guard_wrong_execution_ref', 'wrong ref': 'guard_wrong_ref'}
        return codes.get(str(exc), original_failure_code(exc))

    review.public_failure_code = safe_failure_code
    output = io.StringIO()
    with contextlib.redirect_stdout(output):
        status = review.main()
    events = []
    for line in output.getvalue().splitlines():
        try:
            events.append(json.loads(line))
        except ValueError:
            pass
    for event in events:
        if event.get('stage') in ('prepared_review', 'stopped', 'review_three_parts'):
            print(json.dumps(event), flush=True)
    plans = [x for x in events if x.get('stage') == 'prepared_review']
    if status or len(plans) != 1 or plans[0]['candidate_count'] == 0:
        # Emit stage names only, never private inventory or references.
        allowed = {'scoped_preflight', 'drive_discovery_start', 'manifest_readback_start',
                   'manifests_read', 'scoped_inventory', 'review_refs_start',
                   'review_quiet_start', 'review_inventory_start', 'review_inventory_result',
                   'review_archive_coverage', 'inventory', 'references_scanned',
                   'hosted_proofs', 'review_final_guard_start', 'review_final_inventory'}
        print(json.dumps({'stage': 'review_diagnostics',
                          'reached': [x['stage'] for x in events if x.get('stage') in allowed]}), flush=True)
        return 1
    digest = plans[0]['plan_sha256']
    execution.require(len(digest) == 64 and all(c in '0123456789abcdef' for c in digest), 'invalid digest')
    with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf8') as out:
        out.write('plan_sha256=' + digest + '\n')
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except Exception:
        print('Approved review stopped; inspect the journal and execution controls.', flush=True)
        sys.exit(1)
