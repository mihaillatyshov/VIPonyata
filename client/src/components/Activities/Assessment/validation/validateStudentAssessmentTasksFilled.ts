import { PyError, PyErrorDict } from "libs/PyError";
import { TAssessmentItemBase, TAssessmentTaskName } from "models/Activity/Items/TAssessmentItems";
import { z, ZodEffects } from "zod";

type TValidateSchemas = {
    [key in TAssessmentTaskName]: z.ZodObject<any> | ZodEffects<any>;
};

const validateSchemas: TValidateSchemas = {
    [TAssessmentTaskName.TEXT]: z.object({}),
    [TAssessmentTaskName.TEST_SINGLE]: z.object({ answer: z.number({ invalid_type_error: "Ответ не выбран" }) }),
    [TAssessmentTaskName.TEST_MULTI]: z.object({ answers: z.number().array().nonempty("Ответы не выбраны") }),
    [TAssessmentTaskName.FIND_PAIR]: z
        .object({ first: z.string().array(), pars_created: z.number() })
        .refine(({ first, pars_created }) => first.length === pars_created, "Не все пары собраны"),
    [TAssessmentTaskName.CREATE_SENTENCE]: z
        .object({
            answers: z.array(z.string().nullable()).optional(),
            inputs: z.array(z.string()).optional(),
        })
        .refine(({ answers, inputs }) => {
            if (answers !== undefined) {
                return answers.length > 0 && answers.every((answer) => answer !== null);
            }
            return inputs !== undefined && inputs.length === 0;
        }, "Не все части расставлены"),
    [TAssessmentTaskName.FILL_SPACES_EXISTS]: z.object({
        answers: z.string({ invalid_type_error: "Не все ответы заполнены" }).array(),
    }),
    [TAssessmentTaskName.FILL_SPACES_BY_HAND]: z.object({
        answers: z.string().min(1, "Не все ответы заполнены").array(),
    }),
    [TAssessmentTaskName.CLASSIFICATION]: z.object({
        inputs: z.string().array().length(0, "Не все ответы использованы"),
    }),
    [TAssessmentTaskName.SENTENCE_ORDER]: z.object({}),
    [TAssessmentTaskName.OPEN_QUESTION]: z.object({ answer: z.string().min(1, "Ответ не может быть пустым") }),
    [TAssessmentTaskName.IMG]: z.object({}),
    [TAssessmentTaskName.AUDIO]: z.object({}),
    [TAssessmentTaskName.DICTATION]: z
        .object({
            segments: z.array(z.object({ id: z.string() })).nonempty(),
            results: z.record(z.object({ correct: z.boolean() })),
        })
        .refine(
            ({ segments, results }) => segments.every((segment) => results[segment.id] !== undefined),
            "Проверьте все предложения диктанта",
        ),
    [TAssessmentTaskName.BLOCK_BEGIN]: z.object({}),
    [TAssessmentTaskName.BLOCK_END]: z.object({}),
};

const validateTask = (task: TAssessmentItemBase): PyError | undefined => {
    try {
        validateSchemas[task.name].parse(task);
    } catch (error: any) {
        return { message: error.errors[0].message, type: "value_error" };
    }
    return undefined;
};

export const validateStudentAssessmentTasksFilled = (
    tasks: TAssessmentItemBase[] | undefined,
): PyErrorDict | undefined => {
    if (tasks === undefined) {
        return undefined;
    }
    const errors: PyErrorDict = { errors: {}, message: "есть невыполненные задания" };

    tasks.forEach((task, i) => {
        const validateResult = validateTask(task);
        if (validateResult === undefined) {
            return;
        }
        errors.errors[`${i}`] = validateResult;
    });

    if (Object.keys(errors.errors).length === 0) {
        return undefined;
    }

    return errors;
};
