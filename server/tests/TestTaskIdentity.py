import json
import unittest
from datetime import datetime
from uuid import uuid4

from server.exceptions.ApiExceptions import InvalidAPIUsage
from server.handlers.teacher.assessment_handlers import AssessmentHandlers, parse_task
from server.handlers.student.assessment_handlers import parse_new_tasks
from server.models.assessment import AssessmentCreateReqStr
from server.models.db_models import Assessment, FinalBoss, HomeworkTry
from server.models.tasks import HomeworkAssignmentCreateReq, TaskBankItemUpdateReq
from server.queries import TeacherDBqueries as queries
from server.task_identity import TASK_ID_KEY, ensure_task_ids
from tests import TestStandaloneTaskBank as fixtures


class TestTaskIdentity(unittest.TestCase):
    setUp = fixtures.TestStandaloneTaskBank.setUp

    def create_source(self, tasks):
        source = queries.AssessmentQueries.create(1, AssessmentCreateReqStr(tasks=json.dumps(tasks)))
        return source.id, json.loads(queries.AssessmentQueries.get_by_id(source.id).tasks)

    def save_source(self, source_id, tasks):
        queries.AssessmentQueries.update(source_id, AssessmentCreateReqStr(tasks=json.dumps(tasks)))
        return json.loads(queries.AssessmentQueries.get_by_id(source_id).tasks)

    def test_insert_reorder_edit_preserve_hidden_customized_and_history_links(self):
        source_id, original = self.create_source([
            {"name": "text", "text": "First"}, {"name": "text", "text": "Second"},
            {"name": "text", "text": "Third"}])
        initial = {item.source_task_id: item for item in queries.get_task_bank_items()}
        first, second, third = [initial[task[TASK_ID_KEY]] for task in original]
        queries.delete_task_bank_item(second.id)
        queries.update_task_bank_item(first.id, TaskBankItemUpdateReq.model_validate({
            "title": "Custom title", "lesson_id": 1, "task": {"name": "text", "text": "Bank only"}}))
        assignment = queries.create_homework_assignment(1, HomeworkAssignmentCreateReq.model_validate({
            "title": "Existing homework", "student_ids": [2], "tasks": [{
                "task_bank_item_id": third.id, "lesson_id": 1, "title": third.title,
                "task": json.loads(third.task_json)}]}))
        snapshot_before = queries.get_homework_assignment_tasks(assignment.id)[0].__json__()
        target = queries.get_homework_assignment_targets(assignment.id)[0]
        with self.sessions.begin() as session:
            session.add(HomeworkTry(assignment_id=assignment.id, target_id=target.id, student_id=2,
                                   start_datetime=datetime(2026, 1, 1), end_datetime=datetime(2026, 1, 1, 0, 1),
                                   done_tasks="[]", checked_tasks="[]"))

        updated = self.save_source(source_id, [
            {"name": "text", "text": "Inserted", TASK_ID_KEY: str(uuid4())},
            {**original[2], "text": "Third edited"},
            {**original[0], "text": "Source edit must not overwrite customization"}, original[1]])
        after = {item.source_task_id: item for item in queries.get_task_bank_items(include_hidden=True)}
        self.assertEqual(len(after), 4)
        self.assertEqual([after[task[TASK_ID_KEY]].id for task in original], [first.id, second.id, third.id])
        self.assertTrue(after[original[1][TASK_ID_KEY]].is_hidden)
        self.assertEqual(after[original[0][TASK_ID_KEY]].title, "Custom title")
        self.assertEqual(json.loads(after[original[0][TASK_ID_KEY]].task_json)["text"], "Bank only")
        self.assertEqual(json.loads(after[original[2][TASK_ID_KEY]].task_json)["text"], "Third edited")
        self.assertEqual(after[original[2][TASK_ID_KEY]].source_task_index, 1)
        self.assertEqual(queries.get_homework_assignment_tasks(assignment.id)[0].__json__(), snapshot_before)
        self.assertEqual(queries.get_task_bank_completion_counts(2, [third.id]), {third.id: 1})
        self.assertEqual([task[TASK_ID_KEY] for task in updated[1:]], [
            original[2][TASK_ID_KEY], original[0][TASK_ID_KEY], original[1][TASK_ID_KEY]])
        self.assertEqual(len(queries.get_task_bank_items(include_hidden=True)), 4)

    def test_removed_source_task_keeps_bank_record_and_is_never_reused_by_position(self):
        source_id, tasks = self.create_source([{"name": "text", "text": "Original"}])
        original_item = queries.get_task_bank_items()[0]
        self.save_source(source_id, [{"name": "text", "text": "Replacement", TASK_ID_KEY: str(uuid4())}])
        items = queries.get_task_bank_items()
        self.assertEqual(len(items), 2)
        retained = queries.get_task_bank_item_by_id(original_item.id)
        self.assertIsNone(retained.source_assessment_id)
        self.assertIsNone(retained.source_task_id)
        self.assertEqual(json.loads(retained.task_json)["text"], "Original")
        replacement = next(item for item in items if item.id != original_item.id)
        self.assertEqual(replacement.source_task_index, 0)
        self.assertNotEqual(replacement.source_task_id, tasks[0][TASK_ID_KEY])

    def test_blocks_keep_ids_and_grouping_changes_without_changing_task_bank_id(self):
        source_id, tasks = self.create_source([
            {"name": "text", "text": "Outside"}, {"name": "block_begin"},
            {"name": "text", "text": "Inside"}, {"name": "block_end"}])
        initial = {item.source_task_id: item for item in queries.get_task_bank_items()}
        self.save_source(source_id, [tasks[1], tasks[0], tasks[2], tasks[3]])
        after = {item.source_task_id: item for item in queries.get_task_bank_items()}
        self.assertEqual(len(after), 2)
        for task in (tasks[0], tasks[2]):
            self.assertEqual(after[task[TASK_ID_KEY]].id, initial[task[TASK_ID_KEY]].id)
            self.assertEqual(after[task[TASK_ID_KEY]].source_block_index, 1)

    def test_legacy_editor_can_keep_unique_exact_matches_without_using_positions(self):
        source_id, tasks = self.create_source([{"name": "text", "text": "A"}, {"name": "text", "text": "B"}])
        updated = self.save_source(source_id, [{"name": "text", "text": "B"}, {"name": "text", "text": "New"}])
        self.assertEqual(updated[0][TASK_ID_KEY], tasks[1][TASK_ID_KEY])
        self.assertNotIn(updated[1][TASK_ID_KEY], [task[TASK_ID_KEY] for task in tasks])

    def test_duplicate_or_invalid_ids_reject_save_without_mutating_the_test(self):
        source_id, tasks = self.create_source([{"name": "text", "text": "Original"}])
        for invalid in ([tasks[0], tasks[0]], [{**tasks[0], TASK_ID_KEY: "not-an-id"}]):
            with self.assertRaises(InvalidAPIUsage):
                self.save_source(source_id, invalid)
            self.assertEqual(json.loads(queries.AssessmentQueries.get_by_id(source_id).tasks), tasks)

    def test_handler_preserves_id_through_validation_and_student_payload_hides_it(self):
        task_id = str(uuid4())
        with self.app.test_request_context(json={"tasks": [{"name": "text", "text": "Hello", TASK_ID_KEY: task_id}]}):
            prepared = AssessmentHandlers.prepare_processing_data()
        self.assertEqual(json.loads(prepared.tasks)[0][TASK_ID_KEY], task_id)
        self.assertNotIn(TASK_ID_KEY, parse_task(json.loads(prepared.tasks)[0]).student_dict())
        self.assertNotIn(TASK_ID_KEY, parse_new_tasks(prepared.tasks)[0])

    def test_legacy_source_get_persists_ids_before_editor_loads_and_final_boss_also_keeps_ids(self):
        with self.sessions.begin() as session:
            source = Assessment(lesson_id=1, tasks='[{"name":"text","text":"Legacy"}]')
            session.add(source)
            session.flush()
            source_id = source.id
        first = json.loads(queries.AssessmentQueries.get_by_id(source_id).tasks)
        self.assertEqual(first, json.loads(queries.AssessmentQueries.get_by_id(source_id).tasks))
        self.assertTrue(first[0][TASK_ID_KEY])
        boss = queries.FinalBossQueries.create(1, AssessmentCreateReqStr(tasks=json.dumps(first)))
        boss_tasks = json.loads(queries.FinalBossQueries.get_by_id(boss.id).tasks)
        self.assertEqual(first, boss_tasks)

    def test_identical_copies_get_distinct_ids_and_ids_survive_round_trip(self):
        tasks = ensure_task_ids([{"name": "text", "text": "Same"}, {"name": "text", "text": "Same"}])
        self.assertNotEqual(tasks[0][TASK_ID_KEY], tasks[1][TASK_ID_KEY])
        self.assertEqual(tasks, ensure_task_ids(tasks))

    def test_copy_of_hidden_task_is_a_new_visible_bank_item(self):
        source_id, tasks = self.create_source([{"name": "text", "text": "Same"}])
        first = queries.get_task_bank_items()[0]
        queries.delete_task_bank_item(first.id)
        self.save_source(source_id, [tasks[0], {**tasks[0], TASK_ID_KEY: str(uuid4())}])
        items = queries.get_task_bank_items(include_hidden=True)
        self.assertEqual(len(items), 2)
        self.assertTrue(next(item for item in items if item.id == first.id).is_hidden)
        self.assertFalse(next(item for item in items if item.id != first.id).is_hidden)
