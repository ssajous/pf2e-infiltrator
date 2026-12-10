import { MODULE_ID } from '../../constants';
import { format, localize } from '../../foundry/i18n';
import { currentState, appendEvent, runPageOf } from '../../foundry/run-store';
import { complicationResolvedEvent, opportunityResultEvent, resultEvent } from '../../rules/events';
import type { EventStamp, LogEvent } from '../../rules/schema/events';
import { type ApplyChoice, type ApplyKind, applyChoice, checkOf } from './apply-model';

type ChatMessage = foundry.documents.ChatMessage;

/** The event each kind of Apply appends: the same as the GM view's buttons, with the option, the PC and the message. */
const EVENT_FOR: Record<ApplyKind, (stamp: EventStamp, choice: ApplyChoice, message: string) => LogEvent> = {
    result: (stamp, { element, degree, option, pc }, message) =>
        resultEvent(stamp, { target: element, degree, option, pc, source: 'chat', message }),
    complication: (stamp, { element, degree, option, pc }, message) =>
        complicationResolvedEvent(stamp, { complication: element, degree, option, pc, message }),
    opportunity: (stamp, { element, degree, option, pc }, message) =>
        opportunityResultEvent(stamp, { opportunity: element, degree, option, pc, message }),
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

function applyControl(choice: ApplyChoice, onApply: () => Promise<void>): HTMLElement {
    const label = labelOf(choice);
    if (choice.applied) return element('p', 'is-applied', format(`Chat.Apply.Applied.${choice.applied}`, { label }));
    if (choice.useGmView)
        return element('p', 'use-gm-view', format(`Chat.Apply.UseGmView.${choice.useGmView}`, { label }));
    const button = element('button', '', format('Chat.Apply.Button', { label }));
    button.setAttribute('type', 'button');
    button.addEventListener('click', () => {
        button.setAttribute('disabled', '');
        void onApply();
    });
    return button;
}

/** Adds the Apply control to a check message on a GM's client. Players never get one. */
function decorate(message: ChatMessage, html: HTMLElement): void {
    const check = checkOf(message.flags);
    const runEntry = check && game.journal.get(check.target.run);
    const runPage = runEntry && runPageOf(runEntry);
    const reading = runPage && currentState(runPage);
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
    const container = element('div', `${MODULE_ID}-apply`, '');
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
        if (game.user.isGM) decorate(message, html);
    });
}

/** Redraws the check messages of a run on a GM's client, so their Apply buttons follow the run's log. */
export function refreshChecksOf(runId: string): void {
    if (!game.user.isGM) return;
    game.messages
        .filter((message) => checkOf(message.flags)?.target.run === runId)
        .forEach((message) => void ui.chat.updateMessage(message));
}
