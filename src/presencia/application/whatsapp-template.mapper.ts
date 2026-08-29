import type {
    FlatTemplateFields,
    RawTemplateComponent,
    TemplateButtonInput,
} from '../domain/whatsapp-template.types';

/** Achata o array bruto de components (Meta real ou sandbox) num formato direto de consumo. */
export function flattenTemplateComponents(
    components: RawTemplateComponent[] | undefined,
): FlatTemplateFields {
    const result: FlatTemplateFields = {
        bodyText: null,
        headerFormat: null,
        headerText: null,
        headerMediaHandle: null,
        footerText: null,
        buttons: [],
    };
    for (const component of components ?? []) {
        if (component.type === 'HEADER') {
            result.headerFormat = component.format ?? null;
            if (component.format === 'TEXT') result.headerText = component.text ?? null;
        } else if (component.type === 'BODY') {
            result.bodyText = component.text ?? null;
        } else if (component.type === 'FOOTER') {
            result.footerText = component.text ?? null;
        } else if (component.type === 'BUTTONS') {
            result.buttons = (component.buttons ?? []).map(
                (b): TemplateButtonInput => ({
                    type: b.type,
                    text: b.text,
                    url: b.url,
                    phoneNumber: b.phone_number,
                }),
            );
        }
    }
    return result;
}
