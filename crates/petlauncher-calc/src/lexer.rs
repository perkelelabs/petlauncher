//! Splits the query text into tokens.

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum DecimalMark {
    Point,
    Comma,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Token {
    /// A number literal in the form that `rust_decimal` reads, for example `0.5` or `1.5e3`.
    Number(String),
    /// A function, constant, keyword or unit name, as typed.
    Name(String),
    Plus,
    Minus,
    Star,
    Slash,
    Caret,
    Percent,
    Open,
    Close,
    Comma,
}

impl Token {
    pub(crate) fn is_binary_operator(&self) -> bool {
        matches!(
            self,
            Token::Plus | Token::Minus | Token::Star | Token::Slash | Token::Caret
        )
    }
}

/// Returns `None` when the text has a character that no calculation uses.
/// The decimal mark is [`DecimalMark::Comma`] when any number literal uses a
/// decimal comma, and [`DecimalMark::Point`] otherwise.
pub(crate) fn tokenize(text: &str) -> Option<(Vec<Token>, DecimalMark)> {
    let chars: Vec<char> = text.chars().collect();
    let mut tokens = Vec::new();
    let mut decimal_mark = DecimalMark::Point;
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        let token = match c {
            c if c.is_whitespace() => {
                i += 1;
                continue;
            }
            '0'..='9' | '.' => {
                let (literal, next, used_comma) = number(&chars, i)?;
                if used_comma {
                    decimal_mark = DecimalMark::Comma;
                }
                i = next;
                tokens.push(Token::Number(literal));
                continue;
            }
            ',' if can_start_number(&tokens)
                && chars.get(i + 1).is_some_and(char::is_ascii_digit) =>
            {
                let (literal, next, used_comma) = number(&chars, i)?;
                if used_comma {
                    decimal_mark = DecimalMark::Comma;
                }
                i = next;
                tokens.push(Token::Number(literal));
                continue;
            }
            c if c.is_alphabetic() || c == '°' || c == '_' => {
                let start = i;
                i += 1;
                while i < chars.len() && (chars[i].is_alphanumeric() || chars[i] == '_') {
                    i += 1;
                }
                tokens.push(Token::Name(chars[start..i].iter().collect()));
                continue;
            }
            '*' if chars.get(i + 1) == Some(&'*') => {
                i += 1;
                Token::Caret
            }
            '+' => Token::Plus,
            '-' | '−' => Token::Minus,
            '*' | '×' => Token::Star,
            '/' | '÷' => Token::Slash,
            '^' => Token::Caret,
            '%' => Token::Percent,
            '(' => Token::Open,
            ')' => Token::Close,
            ',' => Token::Comma,
            _ => return None,
        };
        tokens.push(token);
        i += 1;
    }
    Some((tokens, decimal_mark))
}

/// True when the next token can start a number literal rather than separate
/// function arguments.
fn can_start_number(tokens: &[Token]) -> bool {
    match tokens.last() {
        None => true,
        Some(
            Token::Plus
            | Token::Minus
            | Token::Star
            | Token::Slash
            | Token::Caret
            | Token::Open
            | Token::Comma,
        ) => true,
        Some(Token::Name(name)) => {
            name.eq_ignore_ascii_case("mod") || name.eq_ignore_ascii_case("of")
        }
        Some(Token::Number(_) | Token::Percent | Token::Close) => false,
    }
}

/// Reads `digits [(. | ,) digits] [e [sign] digits]` from `start`. Returns the
/// literal, the index after it and whether a decimal comma with digits was used.
fn number(chars: &[char], start: usize) -> Option<(String, usize, bool)> {
    let digits_from = |mut i: usize, text: &mut String| {
        while let Some(c) = chars.get(i).filter(|c| c.is_ascii_digit()) {
            text.push(*c);
            i += 1;
        }
        i
    };

    let mut integer = String::new();
    let mut i = digits_from(start, &mut integer);
    let mut fraction = String::new();
    let mut used_comma = false;
    match chars.get(i) {
        Some(&'.') => {
            i = digits_from(i + 1, &mut fraction);
        }
        Some(&',')
            if chars.get(i + 1).is_some_and(char::is_ascii_digit)
                || (!integer.is_empty() && i + 1 == chars.len()) =>
        {
            i = digits_from(i + 1, &mut fraction);
            used_comma = !fraction.is_empty();
        }
        _ => {}
    }
    if integer.is_empty() && fraction.is_empty() {
        return None;
    }

    let mut literal = if integer.is_empty() {
        "0".into()
    } else {
        integer
    };
    if !fraction.is_empty() {
        literal.push('.');
        literal.push_str(&fraction);
    }

    if matches!(chars.get(i), Some('e' | 'E')) {
        let mut j = i + 1;
        let mut exponent = String::from("e");
        if let Some(sign @ ('+' | '-')) = chars.get(j) {
            exponent.push(*sign);
            j += 1;
        }
        if chars.get(j).is_some_and(char::is_ascii_digit) {
            i = digits_from(j, &mut exponent);
            literal.push_str(&exponent);
        }
    }
    Some((literal, i, used_comma))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn number_literal(text: &str) -> String {
        match tokenize(text).unwrap().0.as_slice() {
            [Token::Number(literal)] => literal.clone(),
            other => panic!("`{text}` gave {other:?}"),
        }
    }

    #[test]
    fn number_literals_get_the_form_that_decimal_reads() {
        assert_eq!(number_literal("42"), "42");
        assert_eq!(number_literal(".5"), "0.5");
        assert_eq!(number_literal(",5"), "0.5");
        assert_eq!(number_literal("5."), "5");
        assert_eq!(number_literal("5,"), "5");
        assert_eq!(number_literal("5,90"), "5.90");
        assert_eq!(number_literal("1.5E3"), "1.5e3");
        assert_eq!(number_literal("1,5E3"), "1.5e3");
        assert_eq!(number_literal("2e-3"), "2e-3");
    }

    #[test]
    fn decimal_mark_is_comma_when_any_number_uses_a_comma() {
        assert_eq!(tokenize("5,90 + 1").unwrap().1, DecimalMark::Comma);
        assert_eq!(tokenize("5,90 + 1.1").unwrap().1, DecimalMark::Comma);
        assert_eq!(tokenize("5.90 + 1").unwrap().1, DecimalMark::Point);
        assert_eq!(tokenize("log(8, 2)").unwrap().1, DecimalMark::Point);
        assert_eq!(tokenize("round(3.14159, 2)").unwrap().1, DecimalMark::Point);
        assert_eq!(tokenize("round(3,14159, 2)").unwrap().1, DecimalMark::Comma);
    }

    #[test]
    fn comma_after_a_number_with_a_mark_is_an_argument_separator() {
        let (tokens, mark) = tokenize("round(3,14159,2)").unwrap();

        assert_eq!(mark, DecimalMark::Comma);
        assert_eq!(
            tokens,
            vec![
                Token::Name("round".into()),
                Token::Open,
                Token::Number("3.14159".into()),
                Token::Comma,
                Token::Number("2".into()),
                Token::Close,
            ]
        );
    }

    #[test]
    fn letter_e_without_exponent_digits_is_a_name() {
        let (tokens, _) = tokenize("2e").unwrap();

        assert_eq!(
            tokens,
            vec![Token::Number("2".into()), Token::Name("e".into())]
        );
    }

    #[test]
    fn number_and_unit_without_space_are_two_tokens() {
        let (tokens, _) = tokenize("5GiB").unwrap();

        assert_eq!(
            tokens,
            vec![Token::Number("5".into()), Token::Name("GiB".into())]
        );
    }

    #[test]
    fn degree_sign_starts_a_name() {
        let (tokens, _) = tokenize("°C").unwrap();

        assert_eq!(tokens, vec![Token::Name("°C".into())]);
    }

    #[test]
    fn double_star_is_the_power_operator() {
        let (tokens, _) = tokenize("2**3").unwrap();

        assert_eq!(tokens[1], Token::Caret);
    }

    #[test]
    fn character_that_no_calculation_uses_gives_none() {
        assert_eq!(tokenize("~/a"), None);
        assert_eq!(tokenize("17:00"), None);
        assert_eq!(tokenize("."), None);
    }
}
