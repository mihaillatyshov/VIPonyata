from flask import Blueprint, send_from_directory
from flask_login import login_required                                                                                  # type: ignore

import server.handlers.student as student_funcs
import server.handlers.teacher as teacher_funcs
from server.handlers.teacher.furigana_handlers import get_furigana_reading
from server.handlers.common import (ALLOWED_AUDIO_EXTENSIONS, ALLOWED_IMG_EXTENSIONS, UPLOAD_AUDIO_FOLDER,
                                    UPLOAD_FOLDER, UPLOAD_IMG_FOLDER, save_audio, save_img, upload_file)
from server.routes.routes_utils import user_selector_function
from server.handlers.student.study_time_handlers import save_study_activity

routes_bp = Blueprint("routes", __name__)


@routes_bp.route("/dictation/check", methods=["POST"])
@login_required
def dictation_check():
    from server.handlers.student.dictation_handlers import check_dictation
    return user_selector_function(None, check_dictation)


@routes_bp.route("/dictation/preview", methods=["POST"])
@login_required
def dictation_preview():
    from server.handlers.teacher.dictation_handlers import preview_dictation
    return user_selector_function(preview_dictation, None)


@routes_bp.route("/dictation/readings", methods=["POST"])
@login_required
def dictation_readings():
    from server.handlers.teacher.dictation_handlers import dictation_readings as readings
    return user_selector_function(readings, None)


@routes_bp.route("/study-activity/<kind>/<int:attempt_id>", methods=["POST"])
@login_required
def study_activity(kind, attempt_id):
    return user_selector_function(None, save_study_activity, kind=kind, attempt_id=attempt_id)


@routes_bp.route("/furigana/reading", methods=["POST"])
@login_required
def furigana_reading():
    return user_selector_function(get_furigana_reading, None)


#########################################################################################################################
################ File ###################################################################################################
#########################################################################################################################
@routes_bp.route("/uploads/<path:path>", methods=["GET"])
def get_uploads(path):
    return send_from_directory(UPLOAD_FOLDER, path)


@routes_bp.route("/upload/img", methods=["POST"])
@login_required
def post_img_upload():
    return upload_file(UPLOAD_IMG_FOLDER, ".webp", ALLOWED_IMG_EXTENSIONS, save_img)


@routes_bp.route("/upload/audio", methods=["POST"])
@login_required
def post_audio_upload():
    return upload_file(UPLOAD_AUDIO_FOLDER, ".mp3", ALLOWED_AUDIO_EXTENSIONS, save_audio)


#########################################################################################################################
################ Course #################################################################################################
#########################################################################################################################
@routes_bp.route("/courses", methods=["GET"])
@login_required
def get_all_courses():
    return user_selector_function(teacher_funcs.get_all_courses, student_funcs.get_all_courses)


@routes_bp.route("/activities/unfinished/end", methods=["POST"])
@login_required
def finish_unfinished_activity():
    return user_selector_function(teacher_funcs.finish_unfinished_activity, student_funcs.finish_unfinished_activity)


@routes_bp.route("/courses/<int:course_id>", methods=["PATCH"])
@login_required
def update_course(course_id):
    return user_selector_function(teacher_funcs.update_course, None, course_id=course_id)


@routes_bp.route("/courses/<int:course_id>", methods=["DELETE"])
@login_required
def delete_course_by_id(course_id):
    return user_selector_function(teacher_funcs.delete_course_by_id, None, course_id=course_id)


@routes_bp.route("/courses", methods=["POST"])
@login_required
def create_course():
    return user_selector_function(teacher_funcs.create_course, None)


@routes_bp.route("/courses/<int:course_id>", methods=["GET"])
@login_required
def get_lessons_by_course_id(course_id):
    return user_selector_function(teacher_funcs.get_lessons_by_course_id,
                                  student_funcs.get_lessons_by_course_id,
                                  course_id=course_id)


@routes_bp.route("/courses/<int:course_id>/users", methods=["GET"])
@login_required
def get_course_users(course_id):
    return user_selector_function(teacher_funcs.get_course_users, None, course_id=course_id)


@routes_bp.route("/courses/<int:course_id>/users", methods=["POST"])
@login_required
def add_or_remove_user_from_course(course_id):
    return user_selector_function(teacher_funcs.add_or_remove_user_from_course, None, course_id=course_id)


#########################################################################################################################
################ Lesson #################################################################################################
#########################################################################################################################
@routes_bp.route("/lessons/<int:lesson_id>", methods=["GET"])
@login_required
def get_lesson_activities(lesson_id):
    return user_selector_function(teacher_funcs.get_lesson_activities,
                                  student_funcs.get_lesson_activities,
                                  lesson_id=lesson_id)


@routes_bp.route("/lessons/<int:course_id>", methods=["POST"])
@login_required
def create_lesson(course_id):
    return user_selector_function(teacher_funcs.create_lesson, None, course_id=course_id)


@routes_bp.route("/lessons/<int:lesson_id>/users", methods=["GET"])
@login_required
def get_lesson_users(lesson_id):
    return user_selector_function(teacher_funcs.get_lesson_users, None, lesson_id=lesson_id)


@routes_bp.route("/lessons/<int:lesson_id>", methods=["PATCH"])
@login_required
def update_lesson(lesson_id):
    return user_selector_function(teacher_funcs.update_lesson, None, lesson_id=lesson_id)


@routes_bp.route("/lessons/<int:lesson_id>", methods=["DELETE"])
@login_required
def delete_lesson_by_id(lesson_id):
    return user_selector_function(teacher_funcs.delete_lesson_by_id, None, lesson_id=lesson_id)


@routes_bp.route("/lessons/<int:lesson_id>/users", methods=["POST"])
@login_required
def add_or_remove_user_from_lesson(lesson_id):
    return user_selector_function(teacher_funcs.add_or_remove_user_from_lesson, None, lesson_id=lesson_id)


#########################################################################################################################
################ Drilling ###############################################################################################
#########################################################################################################################
@routes_bp.route("/drilling/<int:activity_id>/newtry", methods=["POST"])
@login_required
def start_new_drilling_try(activity_id):
    return user_selector_function(None, student_funcs.DrillingHandlers.start_new_try, activity_id=activity_id)


@routes_bp.route("/drilling/<int:activity_id>/continuetry", methods=["POST"])
@login_required
def continue_drilling_try(activity_id):
    return user_selector_function(None, student_funcs.DrillingHandlers.continue_try, activity_id=activity_id)


@routes_bp.route("/drilling/<int:activity_id>/endtry", methods=["POST"])
@login_required
def end_drilling_try(activity_id):
    return user_selector_function(None, student_funcs.DrillingHandlers.end_try, activity_id=activity_id)


@routes_bp.route("/drilling/<int:activity_id>/newdonetask", methods=["POST"])
@login_required
def add_drilling_new_done_tasks(activity_id):
    return user_selector_function(None, student_funcs.DrillingHandlers.add_new_done_tasks, activity_id=activity_id)


@routes_bp.route("/drilling/<int:activity_id>", methods=["GET"])
@login_required
def get_drilling_by_id(activity_id):
    return user_selector_function(teacher_funcs.DrillingHandlers.get_by_id,
                                  student_funcs.DrillingHandlers.get_by_id,
                                  activity_id=activity_id)


@routes_bp.route("/drilling/<int:activity_id>", methods=["PATCH"])
@login_required
def update_drilling(activity_id):
    return user_selector_function(teacher_funcs.DrillingHandlers.update, None, activity_id=activity_id)


@routes_bp.route("/drilling/<int:activity_id>", methods=["DELETE"])
@login_required
def delete_drilling_by_id(activity_id):
    return user_selector_function(teacher_funcs.DrillingHandlers.delete_by_id, None, activity_id=activity_id)


@routes_bp.route("/drilling/<int:lesson_id>", methods=["POST"])
@login_required
def create_drilling(lesson_id):
    return user_selector_function(teacher_funcs.DrillingHandlers.create, None, lesson_id=lesson_id)


#########################################################################################################################
################ Hieroglyph #############################################################################################
#########################################################################################################################
@routes_bp.route("/hieroglyph/<int:activity_id>/newtry", methods=["POST"])
@login_required
def start_new_hieroglyph_try(activity_id):
    return user_selector_function(None, student_funcs.HieroglyphHandlers.start_new_try, activity_id=activity_id)


@routes_bp.route("/hieroglyph/<int:activity_id>/continuetry", methods=["POST"])
@login_required
def continue_hieroglyph_try(activity_id):
    return user_selector_function(None, student_funcs.HieroglyphHandlers.continue_try, activity_id=activity_id)


@routes_bp.route("/hieroglyph/<int:activity_id>/endtry", methods=["POST"])
@login_required
def end_hieroglyph_try(activity_id):
    return user_selector_function(None, student_funcs.HieroglyphHandlers.end_try, activity_id=activity_id)


@routes_bp.route("/hieroglyph/<int:activity_id>/newdonetask", methods=["POST"])
@login_required
def add_hieroglyph_new_done_tasks(activity_id):
    return user_selector_function(None, student_funcs.HieroglyphHandlers.add_new_done_tasks, activity_id=activity_id)


@routes_bp.route("/hieroglyph/<int:activity_id>", methods=["GET"])
@login_required
def get_hieroglyph_by_id(activity_id):
    return user_selector_function(teacher_funcs.HieroglyphHandlers.get_by_id,
                                  student_funcs.HieroglyphHandlers.get_by_id,
                                  activity_id=activity_id)


@routes_bp.route("/hieroglyph/<int:activity_id>", methods=["PATCH"])
@login_required
def update_hieroglyph(activity_id):
    return user_selector_function(teacher_funcs.HieroglyphHandlers.update, None, activity_id=activity_id)


@routes_bp.route("/hieroglyph/<int:activity_id>", methods=["DELETE"])
@login_required
def delete_hieroglyph_by_id(activity_id):
    return user_selector_function(teacher_funcs.HieroglyphHandlers.delete_by_id, None, activity_id=activity_id)


@routes_bp.route("/hieroglyph/<int:lesson_id>", methods=["POST"])
@login_required
def create_hieroglyph(lesson_id):
    return user_selector_function(teacher_funcs.HieroglyphHandlers.create, None, lesson_id=lesson_id)


#########################################################################################################################
################ Assessment #############################################################################################
#########################################################################################################################
@routes_bp.route("/assessment/assignments", methods=["GET"])
@login_required
def get_assessment_assignments():
    return user_selector_function(teacher_funcs.get_assessment_assignments, None)


@routes_bp.route("/assessment/<int:activity_id>/donetries", methods=["GET"])
@login_required
def get_assessment_done_tries(activity_id):
    return user_selector_function(teacher_funcs.AssessmentHandlers.get_done_tries,
                                  student_funcs.AssessmentHandlers.get_done_tries,
                                  activity_id=activity_id)


@routes_bp.route("/assessment/donetries/<int:done_try_id>", methods=["GET"])
@login_required
def get_assessment_done_try(done_try_id):
    return user_selector_function(teacher_funcs.AssessmentHandlers.get_done_try,
                                  student_funcs.AssessmentHandlers.get_done_try,
                                  done_try_id=done_try_id)


@routes_bp.route("/assessment/donetries/<int:done_try_id>", methods=["PATCH"])
@login_required
def set_assessment_done_try_checks(done_try_id):
    return user_selector_function(teacher_funcs.AssessmentHandlers.set_done_try_check, None, done_try_id=done_try_id)


@routes_bp.route("/assessment/<int:activity_id>/newtry", methods=["POST"])
@login_required
def start_new_assessment_try(activity_id):
    return user_selector_function(None, student_funcs.AssessmentHandlers.start_new_try, activity_id=activity_id)


@routes_bp.route("/assessment/<int:activity_id>/continuetry", methods=["POST"])
@login_required
def continue_assessment_try(activity_id):
    return user_selector_function(None, student_funcs.AssessmentHandlers.continue_try, activity_id=activity_id)


@routes_bp.route("/assessment/<int:activity_id>/endtry", methods=["POST"])
@login_required
def end_assessment_try(activity_id):
    return user_selector_function(None, student_funcs.AssessmentHandlers.end_try, activity_id=activity_id)


@routes_bp.route("/assessment/<int:activity_id>/newdonetasks", methods=["POST"])
@login_required
def add_assessment_new_done_tasks(activity_id):
    return user_selector_function(None, student_funcs.AssessmentHandlers.add_new_done_tasks, activity_id=activity_id)


@routes_bp.route("/assessment/<int:activity_id>/checkblock", methods=["POST"])
@login_required
def check_assessment_block_tasks(activity_id):
    return user_selector_function(None, student_funcs.AssessmentHandlers.check_block_tasks, activity_id=activity_id)


@routes_bp.route("/assessment/<int:activity_id>", methods=["GET"])
@login_required
def get_assessment_by_id(activity_id):
    return user_selector_function(teacher_funcs.AssessmentHandlers.get_by_id,
                                  student_funcs.AssessmentHandlers.get_by_id,
                                  activity_id=activity_id)


@routes_bp.route("/assessment/<int:activity_id>", methods=["PATCH"])
@login_required
def update_assessment(activity_id):
    return user_selector_function(teacher_funcs.AssessmentHandlers.update, None, activity_id=activity_id)


@routes_bp.route("/assessment/<int:activity_id>", methods=["DELETE"])
@login_required
def delete_assessment_by_id(activity_id):
    return user_selector_function(teacher_funcs.AssessmentHandlers.delete_by_id, None, activity_id=activity_id)


@routes_bp.route("/assessment/<int:lesson_id>", methods=["POST"])
@login_required
def create_assessment(lesson_id):
    return user_selector_function(teacher_funcs.AssessmentHandlers.create, None, lesson_id=lesson_id)


#########################################################################################################################
################ Dictionary #############################################################################################
#########################################################################################################################
@routes_bp.route("/dictionary", methods=["GET"])
@login_required
def get_dictionary():
    return user_selector_function(teacher_funcs.get_dictionary, student_funcs.get_dictionary)


@routes_bp.route("/dictionary/count", methods=["GET"])
@login_required
def get_dictionary_count():
    return user_selector_function(None, student_funcs.get_dictionary_count)


@routes_bp.route("/dictionary", methods=["POST"])
@login_required
def create_dictionary():
    return user_selector_function(teacher_funcs.create_dictionary, None)


@routes_bp.route("/dictionary/clear", methods=["DELETE"])
@login_required
def clear_dictionary():
    return user_selector_function(teacher_funcs.clear_dictionary, None)


@routes_bp.route("/dictionary/<int:id>/img", methods=["POST"])
@login_required
def add_img_to_dictionary(id):
    return user_selector_function(teacher_funcs.add_img_to_dictionary, student_funcs.add_img_to_dictionary, id=id)


@routes_bp.route("/dictionary/<int:id>/association", methods=["POST"])
@login_required
def add_association_to_dictionary(id):
    return user_selector_function(None, student_funcs.add_association_to_dictionary, id=id)


#########################################################################################################################
################ Review #################################################################################################
#########################################################################################################################
@routes_bp.route("/review", methods=["GET"])
@login_required
def get_review_catalog():
    return user_selector_function(teacher_funcs.get_review_catalog, None)


@routes_bp.route("/review/dictionaries", methods=["POST"])
@login_required
def create_review_dictionary():
    return user_selector_function(teacher_funcs.create_review_dictionary, None)


@routes_bp.route("/review/categories", methods=["POST"])
@login_required
def create_review_category():
    return user_selector_function(teacher_funcs.create_review_category, None)


@routes_bp.route("/review/categories/<int:category_id>", methods=["PATCH"])
@login_required
def update_review_category(category_id):
    return user_selector_function(teacher_funcs.update_review_category, None, category_id=category_id)


@routes_bp.route("/review/categories/<int:category_id>", methods=["DELETE"])
@login_required
def delete_review_category(category_id):
    return user_selector_function(teacher_funcs.delete_review_category, None, category_id=category_id)


@routes_bp.route("/review/words/<int:word_id>/categories", methods=["PATCH"])
@login_required
def update_review_word_categories(word_id):
    return user_selector_function(teacher_funcs.update_review_word_categories, None, word_id=word_id)


@routes_bp.route("/review/dictionaries/<int:dictionary_id>", methods=["PATCH"])
@login_required
def update_review_dictionary(dictionary_id):
    return user_selector_function(teacher_funcs.update_review_dictionary, None, dictionary_id=dictionary_id)


@routes_bp.route("/review/dictionaries/<int:dictionary_id>", methods=["DELETE"])
@login_required
def delete_review_dictionary(dictionary_id):
    return user_selector_function(teacher_funcs.delete_review_dictionary, None, dictionary_id=dictionary_id)


@routes_bp.route("/review/topics", methods=["POST"])
@login_required
def create_review_topic():
    return user_selector_function(teacher_funcs.create_review_topic, None)


@routes_bp.route("/review/topics/<int:topic_id>", methods=["PATCH"])
@login_required
def update_review_topic(topic_id):
    return user_selector_function(teacher_funcs.update_review_topic, None, topic_id=topic_id)


@routes_bp.route("/review/topics/<int:topic_id>", methods=["DELETE"])
@login_required
def delete_review_topic(topic_id):
    return user_selector_function(teacher_funcs.delete_review_topic, None, topic_id=topic_id)


@routes_bp.route("/review/topics/<int:topic_id>/columns", methods=["PATCH"])
@login_required
def update_review_topic_columns(topic_id):
    return user_selector_function(teacher_funcs.update_review_topic_columns, None, topic_id=topic_id)


@routes_bp.route("/review/words", methods=["POST"])
@login_required
def create_review_word():
    return user_selector_function(teacher_funcs.create_review_word, None)


@routes_bp.route("/review/words/<int:word_id>", methods=["PATCH"])
@login_required
def update_review_word(word_id):
    return user_selector_function(teacher_funcs.update_review_word, None, word_id=word_id)


@routes_bp.route("/review/words/<int:word_id>/memory-state", methods=["PATCH"])
@login_required
def update_review_word_memory_state(word_id):
    return user_selector_function(teacher_funcs.update_review_word_memory_state, None, word_id=word_id)


@routes_bp.route("/review/training/session-results", methods=["POST"])
@login_required
def apply_review_training_session_results():
    return user_selector_function(teacher_funcs.apply_review_training_session_results, None)


@routes_bp.route("/review/words/<int:word_id>", methods=["DELETE"])
@login_required
def delete_review_word(word_id):
    return user_selector_function(teacher_funcs.delete_review_word, None, word_id=word_id)


#########################################################################################################################
################ Quizlet ################################################################################################
#########################################################################################################################
@routes_bp.route("/quizlet/groups", methods=["GET"])
@login_required
def get_quizlet_groups():
    return user_selector_function(teacher_funcs.get_quizlet_groups, student_funcs.get_quizlet_catalog)


@routes_bp.route("/quizlet/groups", methods=["POST"])
@login_required
def create_quizlet_group():
    return user_selector_function(teacher_funcs.create_quizlet_group, None)


@routes_bp.route("/quizlet/groups/<int:group_id>", methods=["PATCH"])
@login_required
def update_quizlet_group(group_id):
    return user_selector_function(teacher_funcs.update_quizlet_group, None, group_id=group_id)


@routes_bp.route("/quizlet/groups/<int:group_id>", methods=["DELETE"])
@login_required
def delete_quizlet_group(group_id):
    return user_selector_function(teacher_funcs.delete_quizlet_group, None, group_id=group_id)


@routes_bp.route("/quizlet/groups/<int:group_id>/subgroups", methods=["POST"])
@login_required
def create_quizlet_subgroup(group_id):
    return user_selector_function(teacher_funcs.create_quizlet_subgroup, None, group_id=group_id)


@routes_bp.route("/quizlet/subgroups/<int:subgroup_id>", methods=["PATCH"])
@login_required
def update_quizlet_subgroup(subgroup_id):
    return user_selector_function(teacher_funcs.update_quizlet_subgroup, None, subgroup_id=subgroup_id)


@routes_bp.route("/quizlet/subgroups/<int:subgroup_id>", methods=["DELETE"])
@login_required
def delete_quizlet_subgroup(subgroup_id):
    return user_selector_function(teacher_funcs.delete_quizlet_subgroup, None, subgroup_id=subgroup_id)


@routes_bp.route("/quizlet/words", methods=["POST"])
@login_required
def add_quizlet_word():
    return user_selector_function(teacher_funcs.add_quizlet_word, None)


@routes_bp.route("/quizlet/words/batch", methods=["POST"])
@login_required
def batch_add_quizlet_words():
    return user_selector_function(teacher_funcs.batch_add_quizlet_words, None)


@routes_bp.route("/quizlet/words/<int:word_id>", methods=["PATCH"])
@login_required
def update_quizlet_word(word_id):
    return user_selector_function(teacher_funcs.update_quizlet_word, None, word_id=word_id)


@routes_bp.route("/quizlet/subgroups/<int:subgroup_id>/words/<int:word_id>", methods=["DELETE"])
@login_required
def remove_quizlet_word_from_subgroup(subgroup_id, word_id):
    return user_selector_function(teacher_funcs.remove_quizlet_word_from_subgroup,
                                  None,
                                  subgroup_id=subgroup_id,
                                  word_id=word_id)


@routes_bp.route("/quizlet/words/<int:word_id>", methods=["DELETE"])
@login_required
def delete_quizlet_word(word_id):
    return user_selector_function(teacher_funcs.delete_quizlet_word, None, word_id=word_id)


@routes_bp.route("/quizlet/personal", methods=["GET"])
@login_required
def get_personal_quizlet():
    return user_selector_function(None, student_funcs.get_personal_quizlet)


@routes_bp.route("/quizlet/personal", methods=["POST"])
@login_required
def create_personal_quizlet_lesson():
    return user_selector_function(None, student_funcs.create_personal_quizlet_lesson)


@routes_bp.route("/quizlet/personal", methods=["PATCH"])
@login_required
def update_personal_quizlet_lesson():
    return user_selector_function(None, student_funcs.update_personal_quizlet_lesson)


@routes_bp.route("/quizlet/personal/subgroups", methods=["POST"])
@login_required
def create_personal_quizlet_subgroup():
    return user_selector_function(None, student_funcs.create_personal_quizlet_subgroup)


@routes_bp.route("/quizlet/personal/subgroups/<int:subgroup_id>", methods=["PATCH"])
@login_required
def update_personal_quizlet_subgroup(subgroup_id):
    return user_selector_function(None, student_funcs.update_personal_quizlet_subgroup, subgroup_id=subgroup_id)


@routes_bp.route("/quizlet/personal/subgroups/<int:subgroup_id>", methods=["DELETE"])
@login_required
def delete_personal_quizlet_subgroup(subgroup_id):
    return user_selector_function(None, student_funcs.delete_personal_quizlet_subgroup, subgroup_id=subgroup_id)


@routes_bp.route("/quizlet/personal/words", methods=["POST"])
@login_required
def add_personal_quizlet_word():
    return user_selector_function(None, student_funcs.add_personal_quizlet_word)


@routes_bp.route("/quizlet/personal/words/<int:word_id>", methods=["PATCH"])
@login_required
def update_personal_quizlet_word(word_id):
    return user_selector_function(None, student_funcs.update_personal_quizlet_word, word_id=word_id)


@routes_bp.route("/quizlet/personal/words/<int:word_id>", methods=["DELETE"])
@login_required
def delete_personal_quizlet_word(word_id):
    return user_selector_function(None, student_funcs.delete_personal_quizlet_word, word_id=word_id)


@routes_bp.route("/quizlet/sessions/start", methods=["POST"])
@login_required
def start_quizlet_session():
    return user_selector_function(None, student_funcs.start_quizlet_session)


@routes_bp.route("/quizlet/sessions/<int:session_id>", methods=["GET"])
@login_required
def get_quizlet_session(session_id):
    return user_selector_function(teacher_funcs.get_quizlet_session,
                                  student_funcs.get_quizlet_session, session_id=session_id)


@routes_bp.route("/quizlet/sessions/active", methods=["GET"])
@login_required
def get_active_quizlet_session():
    return user_selector_function(None, student_funcs.get_active_quizlet_session)


@routes_bp.route("/quizlet/sessions/<int:session_id>/mistakes", methods=["GET"])
@login_required
def get_quizlet_session_mistakes(session_id):
    return user_selector_function(teacher_funcs.get_quizlet_session_mistakes,
                                  student_funcs.get_quizlet_session_mistakes, session_id=session_id)


@routes_bp.route("/quizlet/sessions/<int:session_id>/pair-attempt", methods=["POST"])
@login_required
def mark_quizlet_pair_attempt(session_id):
    return user_selector_function(None, student_funcs.mark_quizlet_pair_attempt, session_id=session_id)


@routes_bp.route("/quizlet/sessions/<int:session_id>/flashcard-answer", methods=["POST"])
@login_required
def mark_quizlet_flashcard_answer(session_id):
    return user_selector_function(None, student_funcs.mark_quizlet_flashcard_answer, session_id=session_id)


@routes_bp.route("/quizlet/sessions/<int:session_id>/writing-answer", methods=["POST"])
@login_required
def mark_quizlet_writing_answer(session_id):
    return user_selector_function(None, student_funcs.mark_quizlet_writing_answer, session_id=session_id)


@routes_bp.route("/quizlet/sessions/<int:session_id>/flashcard-viewed", methods=["POST"])
@login_required
def mark_quizlet_flashcard_viewed(session_id):
    return user_selector_function(None, student_funcs.mark_quizlet_flashcard_viewed, session_id=session_id)


@routes_bp.route("/quizlet/sessions/<int:session_id>/save-progress", methods=["POST"])
@login_required
def save_quizlet_progress(session_id):
    return user_selector_function(None, student_funcs.save_quizlet_progress, session_id=session_id)


@routes_bp.route("/quizlet/sessions/<int:session_id>/end", methods=["POST"])
@login_required
def end_quizlet_session(session_id):
    return user_selector_function(None, student_funcs.end_quizlet_session, session_id=session_id)


@routes_bp.route("/quizlet/sessions/retry-incorrect", methods=["POST"])
@login_required
def retry_quizlet_incorrect_words():
    return user_selector_function(None, student_funcs.retry_quizlet_incorrect_words)


@routes_bp.route("/quizlet/sessions/retry-all", methods=["POST"])
@login_required
def retry_quizlet_all_words():
    return user_selector_function(None, student_funcs.retry_quizlet_all_words)


@routes_bp.route("/quizlet/sessions/stats", methods=["GET"])
@login_required
def get_quizlet_sessions_stats():
    return user_selector_function(None, student_funcs.get_quizlet_sessions_stats)


@routes_bp.route("/quizlet/assignments/options", methods=["GET"])
@login_required
def get_quizlet_assignment_options():
    return user_selector_function(teacher_funcs.get_quizlet_assignment_options, None)


@routes_bp.route("/quizlet/students-dictionaries", methods=["GET"])
@login_required
def get_students_personal_quizlet_cards():
    return user_selector_function(teacher_funcs.get_students_personal_quizlet_cards, None)


@routes_bp.route("/quizlet/students-dictionaries/<int:student_id>", methods=["GET"])
@login_required
def get_student_personal_quizlet(student_id):
    return user_selector_function(teacher_funcs.get_student_personal_quizlet, None, student_id=student_id)


@routes_bp.route("/quizlet/students-dictionaries/<int:student_id>/hidden", methods=["POST"])
@login_required
def hide_student_personal_quizlet(student_id):
    return user_selector_function(teacher_funcs.hide_student_personal_quizlet, None, student_id=student_id)


@routes_bp.route("/quizlet/students-dictionaries/<int:student_id>/hidden", methods=["DELETE"])
@login_required
def show_student_personal_quizlet(student_id):
    return user_selector_function(teacher_funcs.show_student_personal_quizlet, None, student_id=student_id)


@routes_bp.route("/quizlet/students-dictionaries/<int:student_id>/lesson", methods=["POST"])
@login_required
def create_student_personal_quizlet_lesson(student_id):
    return user_selector_function(teacher_funcs.create_student_personal_quizlet_lesson, None, student_id=student_id)


@routes_bp.route("/quizlet/students-dictionaries/<int:student_id>/lesson", methods=["PATCH"])
@login_required
def update_student_personal_quizlet_lesson(student_id):
    return user_selector_function(teacher_funcs.update_student_personal_quizlet_lesson, None, student_id=student_id)


@routes_bp.route("/quizlet/students-dictionaries/<int:student_id>/subgroups", methods=["POST"])
@login_required
def create_student_personal_quizlet_subgroup(student_id):
    return user_selector_function(teacher_funcs.create_student_personal_quizlet_subgroup, None, student_id=student_id)


@routes_bp.route("/quizlet/students-dictionaries/<int:student_id>/subgroups/<int:subgroup_id>", methods=["PATCH"])
@login_required
def update_student_personal_quizlet_subgroup(student_id, subgroup_id):
    return user_selector_function(teacher_funcs.update_student_personal_quizlet_subgroup,
                                  None,
                                  student_id=student_id,
                                  subgroup_id=subgroup_id)


@routes_bp.route("/quizlet/students-dictionaries/<int:student_id>/subgroups/<int:subgroup_id>", methods=["DELETE"])
@login_required
def delete_student_personal_quizlet_subgroup(student_id, subgroup_id):
    return user_selector_function(teacher_funcs.delete_student_personal_quizlet_subgroup,
                                  None,
                                  student_id=student_id,
                                  subgroup_id=subgroup_id)


@routes_bp.route("/quizlet/students-dictionaries/<int:student_id>/words-batch", methods=["POST"])
@login_required
def batch_update_student_personal_quizlet_words(student_id):
    return user_selector_function(teacher_funcs.batch_update_student_personal_quizlet_words,
                                  None,
                                  student_id=student_id)


@routes_bp.route("/quizlet/students-dictionaries/<int:student_id>/words", methods=["POST"])
@login_required
def add_student_personal_quizlet_word(student_id):
    return user_selector_function(teacher_funcs.add_student_personal_quizlet_word, None, student_id=student_id)


@routes_bp.route("/quizlet/students-dictionaries/<int:student_id>/words/<int:word_id>", methods=["PATCH"])
@login_required
def update_student_personal_quizlet_word(student_id, word_id):
    return user_selector_function(teacher_funcs.update_student_personal_quizlet_word,
                                  None,
                                  student_id=student_id,
                                  word_id=word_id)


@routes_bp.route("/quizlet/students-dictionaries/<int:student_id>/words/<int:word_id>", methods=["DELETE"])
@login_required
def delete_student_personal_quizlet_word(student_id, word_id):
    return user_selector_function(teacher_funcs.delete_student_personal_quizlet_word,
                                  None,
                                  student_id=student_id,
                                  word_id=word_id)


@routes_bp.route("/quizlet/assignments", methods=["POST"])
@login_required
def create_quizlet_assignment():
    return user_selector_function(teacher_funcs.create_quizlet_assignment, None)


@routes_bp.route("/quizlet/assignments", methods=["GET"])
@login_required
def get_quizlet_assignments():
    return user_selector_function(teacher_funcs.get_quizlet_assignments, None)


@routes_bp.route("/quizlet/assignments/<int:assignment_id>/instruction", methods=["PATCH"])
@login_required
def update_quizlet_assignment_instruction(assignment_id):
    return user_selector_function(teacher_funcs.update_quizlet_assignment_instruction, None, assignment_id=assignment_id)


@routes_bp.route("/quizlet/assignment-targets/<int:target_id>", methods=["DELETE"])
@login_required
def cancel_quizlet_assignment_target(target_id):
    return user_selector_function(teacher_funcs.cancel_quizlet_assignment_target, None, target_id=target_id)


@routes_bp.route("/quizlet/assignments/my", methods=["GET"])
@login_required
def get_my_quizlet_assignments():
    return user_selector_function(None, student_funcs.get_my_quizlet_assignments)


@routes_bp.route("/quizlet/assignments/<int:assignment_id>/start", methods=["POST"])
@login_required
def start_quizlet_assignment_session(assignment_id):
    return user_selector_function(None, student_funcs.start_quizlet_assignment_session, assignment_id=assignment_id)


#########################################################################################################################
################ Tasks ##################################################################################################
#########################################################################################################################
@routes_bp.route("/tasks/options", methods=["GET"])
@login_required
def get_tasks_options():
    return user_selector_function(teacher_funcs.get_tasks_options, None)


@routes_bp.route("/tasks/bank", methods=["GET"])
@login_required
def get_task_bank():
    return user_selector_function(teacher_funcs.get_task_bank, None)


@routes_bp.route("/tasks/bank", methods=["POST"])
@login_required
def create_task_bank_item():
    return user_selector_function(teacher_funcs.create_task_bank_item, None)


@routes_bp.route("/tasks/bank/<int:item_id>", methods=["PATCH"])
@login_required
def update_task_bank_item(item_id):
    return user_selector_function(teacher_funcs.update_task_bank_item, None, item_id=item_id)


@routes_bp.route("/tasks/bank/<int:item_id>/hidden", methods=["DELETE"])
@login_required
def restore_task_bank_item(item_id):
    return user_selector_function(teacher_funcs.restore_task_bank_item, None, item_id=item_id)


@routes_bp.route("/tasks/bank/<int:item_id>", methods=["DELETE"])
@login_required
def delete_task_bank_item(item_id):
    return user_selector_function(teacher_funcs.delete_task_bank_item, None, item_id=item_id)


@routes_bp.route("/tasks/bank/standalone-lessons/<int(signed=True):lesson_id>/image", methods=["PATCH"])
@login_required
def set_standalone_task_bank_lesson_image(lesson_id):
    return user_selector_function(teacher_funcs.set_standalone_task_bank_lesson_image, None, lesson_id=lesson_id)


@routes_bp.route("/tasks/bank/standalone-lessons", methods=["POST"])
@login_required
def create_standalone_task_bank_lesson():
    return user_selector_function(teacher_funcs.create_standalone_task_bank_lesson, None)


@routes_bp.route("/tasks/bank/standalone-lessons/<int(signed=True):lesson_id>", methods=["PATCH"])
@login_required
def rename_standalone_task_bank_lesson(lesson_id):
    return user_selector_function(teacher_funcs.rename_standalone_task_bank_lesson, None, lesson_id=lesson_id)


@routes_bp.route("/tasks/bank/lessons/<int(signed=True):lesson_id>/hidden", methods=["POST"])
@login_required
def hide_task_bank_lesson(lesson_id):
    return user_selector_function(teacher_funcs.hide_task_bank_lesson, None, lesson_id=lesson_id)


@routes_bp.route("/tasks/bank/lessons/<int(signed=True):lesson_id>/hidden", methods=["DELETE"])
@login_required
def show_task_bank_lesson(lesson_id):
    return user_selector_function(teacher_funcs.show_task_bank_lesson, None, lesson_id=lesson_id)


@routes_bp.route("/tasks/assignments", methods=["POST"])
@login_required
def create_homework_assignment():
    return user_selector_function(teacher_funcs.create_homework_assignment, None)


@routes_bp.route("/tasks/assignments", methods=["GET"])
@login_required
def get_homework_assignments():
    return user_selector_function(teacher_funcs.get_homework_assignments, None)


@routes_bp.route("/tasks/assignment-targets/<int:target_id>", methods=["DELETE"])
@login_required
def cancel_homework_assignment_target(target_id):
    return user_selector_function(teacher_funcs.cancel_homework_assignment_target, None, target_id=target_id)


@routes_bp.route("/tasks/assignments/my", methods=["GET"])
@login_required
def get_my_homework_assignments():
    return user_selector_function(None, student_funcs.get_my_homework_assignments)


@routes_bp.route("/tasks/assignments/<int:assignment_id>/start", methods=["POST"])
@login_required
def start_homework_assignment(assignment_id):
    return user_selector_function(None, student_funcs.start_homework_assignment, assignment_id=assignment_id)


@routes_bp.route("/tasks/assignments/<int:assignment_id>/save", methods=["POST"])
@login_required
def save_homework_assignment(assignment_id):
    return user_selector_function(None, student_funcs.save_homework_assignment, assignment_id=assignment_id)


@routes_bp.route("/tasks/assignments/<int:assignment_id>/end", methods=["POST"])
@login_required
def end_homework_assignment(assignment_id):
    return user_selector_function(None, student_funcs.end_homework_assignment, assignment_id=assignment_id)


@routes_bp.route("/tasks/tries/<int:homework_try_id>", methods=["GET"])
@login_required
def get_homework_try(homework_try_id):
    return user_selector_function(teacher_funcs.get_homework_try_result,
                                  student_funcs.get_homework_try,
                                  homework_try_id=homework_try_id)


#########################################################################################################################
################ Notifications ##########################################################################################
#########################################################################################################################
@routes_bp.route("/notifications", methods=["GET"])
@login_required
def get_notifications():
    return user_selector_function(teacher_funcs.get_notifications, student_funcs.get_notifications)


@routes_bp.route("/notifications/unread_count", methods=["GET"])
@login_required
def get_unread_notifications_count():
    return user_selector_function(teacher_funcs.get_unread_notifications_count,
                                  student_funcs.get_unread_notifications_count)


@routes_bp.route("/notifications/history", methods=["GET"])
@login_required
def get_notifications_history():
    return user_selector_function(teacher_funcs.get_history, None)


@routes_bp.route("/notifications/history/students", methods=["GET"])
@login_required
def get_notifications_history_students():
    return user_selector_function(teacher_funcs.get_history_students, None)


@routes_bp.route("/notifications/read", methods=["POST"])
@login_required
def mark_notifications_as_read():
    return user_selector_function(teacher_funcs.mark_notifications_as_read, student_funcs.mark_notifications_as_read)


@routes_bp.route("/notifications/read_all", methods=["POST"])
@login_required
def mark_all_notifications_as_read():
    return user_selector_function(teacher_funcs.mark_all_notifications_as_read,
                                  student_funcs.mark_all_notifications_as_read)
