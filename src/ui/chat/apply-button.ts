import { MODULE_ID } from '../../constants';
import { format, localize } from '../../foundry/i18n';
import { type RunReading, appendEvent, currentState, runPageOf } from '../../foundry/run-store';
import {
    complicationResolvedEvent,
    opportunityResultEvent,
    preparationResultEvent,
    resultEvent,
} from '../../rules/events';
import type { EventStamp, LogEvent } from '../../rules/schema/events';
import { type ApplyChoice, type ApplyKind, applyChoice, checkOf } from './apply-model';

type ChatMessage = foundry.documents.ChatMessage;
type JournalEntryPage = foundry.documents.JournalEntryPage;

/** The event each kind of Apply appends: the same as the GM view's buttons, with the option, the PC and the message. */
const EVENT_FOR: Record<ApplyKind, (stamp: EventStamp, choice: ApplyChoice, message: string) => LogEvent> = {
    result: (stamp, { element, degree, option, pc }, message) =>
        resultEvent(stamp, { target: element, degree, option, pc, source: 'chat', message }),
    complication: (stamp, { element, degree, option, pc }, message) =>
        complicationResolvedEvent(stamp, { complication: element, degree, option, pc, message }),
    opportunity: (stamp, { element, degree, option, pc }, message) =>
        opportunityResultEvent(stamp, { opportunity: element, degree, option, pc, message }),
    preparation: (stamp, { element, degree, option, pc }, message) =>
        preparationResultEvent(stamp, { activity: element, degree, option, pc, message }),
};

/** "Success: +1 IP, The Wharf Door (Talk your way past.)". */
function labelOf(choice: ApplyChoice): string {
    const words = { degree: localize(`Degree.${choice.degree}`), name: choice.name, option: choice.optionName };
    const { core } = choice;
    if (!core || (core.ip === 0 && core.ap === 0)) return format('Chat.Apply.Plain', words);
    const effect = core.ip > 0 ? format('Chat.Apply.Ip', { ip: core.ip }) : format('Chat.Apply.Ap', { ap: core.ap });
    return format('Chat.Apply.WithEffect', { ...words, effect });
}

function element(tag: string, className: string, text: string): HTMLElement {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
}

function applyControl(choice: ApplyChoice, onApply: () => Promise<unknown>): HTMLElement {
    const label = labelOf(choice);
    if (choice.applied) return element('p', 'is-applied', format(`Chat.Apply.Applied.${choice.applied}`, { label }));
    if (choice.useGmView)
        return element('p', 'use-gm-view', format(`Chat.Apply.UseGmView.${choice.useGmView}`, { label }));
    const button = element('button', '', format('Chat.Apply.Button', { label }));
    button.setAttribute('type', 'button');
    button.addEventListener('click', () => {
        button.setAttribute('disabled', '');
        onApply().catch((error: unknown) => {
            console.error(error);
            ui.notifications.error(localize('Errors.ApplyFailed'));
            button.removeAttribute('disabled');
        });
    });
    return button;
}

const CONTROL_CLASS = `${MODULE_ID}-apply`;

/** A run as its check messages read it: its page and its replayed state, or nothing when the run is gone. */
interface RunForChecks {
    runPage?: JournalEntryPage;
    reading?: RunReading;
}

function runForChecks(runId: string): RunForChecks {
    const runEntry = game.journal.get(runId);
    const runPage = runEntry && runPageOf(runEntry);
    return runPage ? { runPage, reading: currentState(runPage) } : {};
}

/**
 * Puts the Apply control on a check message's element, replacing one already there, so it can be drawn again in
 * place. Players never get one.
 */
function decorate(message: ChatMessage, html: HTMLElement, { runPage, reading }: RunForChecks): void {
    html.querySelectorAll(`.${CONTROL_CLASS}`).forEach((control) => control.remove());
    const check = checkOf(message.flags);
    if (!check || !runPage || !reading?.ok) return;
    const { view } = reading;
    const choice = applyChoice({
        design: view.design,
        state: view.state,
        members: view.party.found ? view.party.party.members : [],
        target: check.target,
        degree: check.degree,
        actor: message.speaker.actor ?? undefined,
        message: message.id,
    });
    if (!choice) return;
    const apply = () => appendEvent(runPage, (stamp) => EVENT_FOR[choice.kind](stamp, choice, message.id));
    const container = element('div', CONTROL_CLASS, '');
    container.append(applyControl(choice, apply));
    (html.querySelector('.message-content') ?? html).append(container);
}

/**
 * The Apply button on check messages that carry this module's roll option (spec section 11). Whether a message was
 * applied is read from the run's log, so undoing the event makes it appliable again; `refreshChecksOf` redraws the
 * messages when the run changes.
 */
export function registerApplyButtons(): void {
    Hooks.on('renderChatMessageHTML', (message, html) => {
        const run = checkOf(message.flags)?.target.run;
        if (game.user.isGM && run) decorate(message, html, runForChecks(run));
    });
}

/**
 * Redraws the Apply controls of a run's check messages on a GM's client, so they follow the run's log. Only the
 * elements already drawn are touched, wherever they are (the chat log, its popout, the notifications), and the run is
 * replayed once for all of them. Asking Foundry to re-render a message it has not drawn would add it to the log
 * (`client/applications/sidebar/tabs/chat.mjs:1395`, Foundry 14.371).
 */
export function refreshChecksOf(runId: string): void {
    if (!game.user.isGM) return;
    const drawn = [...document.querySelectorAll<HTMLElement>('.message[data-message-id]')].flatMap((html) => {
        const message = game.messages.get(html.dataset.messageId ?? '');
        return message && checkOf(message.flags)?.target.run === runId ? [{ message, html }] : [];
    });
    if (drawn.length === 0) return;
    const run = runForChecks(runId);
    drawn.forEach(({ message, html }) => decorate(message, html, run));
}
