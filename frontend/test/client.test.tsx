// @vitest-environment jsdom
import React from 'react';
import {describe,it,expect} from 'vitest';
import {render,screen} from '@testing-library/react';
import {inputMoney,money} from '../app/client';
describe('currency entry',()=>{
 it('converts decimal rupees to exact integer paise',()=>{expect(inputMoney.parse('12.34')).toBe(1234);expect(inputMoney.parse('0.01')).toBe(1);expect(inputMoney.safeParse('0.001').success).toBe(false);expect(inputMoney.safeParse('-1').success).toBe(false)});
 it('renders accessible currency value',()=>{render(<div aria-label="Wallet balance">{money(123456)}</div>);expect(screen.getByLabelText('Wallet balance').textContent).toContain('1,234.56')});
});
